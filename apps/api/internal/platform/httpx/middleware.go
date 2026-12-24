package httpx

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"log/slog"
	"net/http"
	"slices"
	"strings"
	"sync"
	"time"
)

type contextKey string

const correlationKey contextKey = "correlation_id"

// HeaderCorrelationID es la cabecera usada para propagar la correlacion.
const HeaderCorrelationID = "X-Correlation-ID"

// CorrelationID devuelve el identificador de correlacion del contexto.
func CorrelationID(ctx context.Context) string {
	if value, ok := ctx.Value(correlationKey).(string); ok {
		return value
	}
	return ""
}

// WithCorrelationID asigna un identificador de correlacion a cada solicitud.
//
// Se acepta el valor entrante solo si tiene forma segura; de lo contrario se
// genera uno nuevo para evitar inyeccion de contenido en los logs.
func WithCorrelationID(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		id := sanitizeCorrelationID(r.Header.Get(HeaderCorrelationID))
		if id == "" {
			id = newCorrelationID()
		}
		ctx := context.WithValue(r.Context(), correlationKey, id)
		w.Header().Set(HeaderCorrelationID, id)
		next.ServeHTTP(w, r.WithContext(ctx))
	})
}

func sanitizeCorrelationID(raw string) string {
	if len(raw) == 0 || len(raw) > 64 {
		return ""
	}
	for _, c := range raw {
		isAllowed := (c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') ||
			(c >= '0' && c <= '9') || c == '-' || c == '_'
		if !isAllowed {
			return ""
		}
	}
	return raw
}

func newCorrelationID() string {
	buffer := make([]byte, 16)
	if _, err := rand.Read(buffer); err != nil {
		// Sin aleatoriedad no se interrumpe la solicitud: se marca el caso.
		return "sin-correlacion"
	}
	return hex.EncodeToString(buffer)
}

// RequestLogger registra cada solicitud en formato estructurado.
//
// No registra cuerpos, cabeceras de autorizacion, cookies ni cadenas de
// consulta, que pueden contener datos personales o secretos.
func RequestLogger(logger *slog.Logger) func(http.Handler) http.Handler {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			start := time.Now()
			recorder := &statusRecorder{ResponseWriter: w, status: http.StatusOK}
			next.ServeHTTP(recorder, r)

			logger.InfoContext(r.Context(), "solicitud http",
				slog.String("method", r.Method),
				slog.String("path", r.URL.Path),
				slog.Int("status", recorder.status),
				slog.Int64("duration_ms", time.Since(start).Milliseconds()),
				slog.String("correlation_id", CorrelationID(r.Context())),
			)
		})
	}
}

type statusRecorder struct {
	http.ResponseWriter
	status      int
	wroteHeader bool
}

func (s *statusRecorder) WriteHeader(status int) {
	if s.wroteHeader {
		return
	}
	s.status = status
	s.wroteHeader = true
	s.ResponseWriter.WriteHeader(status)
}

// CORS restringe el acceso a los origenes declarados.
//
// No se admiten comodines: el frontend se despliega en origenes conocidos.
func CORS(allowedOrigins []string) func(http.Handler) http.Handler {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			origin := r.Header.Get("Origin")
			if origin != "" && slices.Contains(allowedOrigins, origin) {
				w.Header().Set("Access-Control-Allow-Origin", origin)
				w.Header().Set("Access-Control-Allow-Credentials", "true")
				w.Header().Set("Access-Control-Allow-Methods", "GET, POST, PUT, PATCH, DELETE, OPTIONS")
				w.Header().Set("Access-Control-Allow-Headers",
					strings.Join([]string{"Content-Type", "Idempotency-Key", HeaderCorrelationID, "X-CSRF-Token"}, ", "))
				w.Header().Set("Access-Control-Max-Age", "600")
			}
			w.Header().Add("Vary", "Origin")

			if r.Method == http.MethodOptions {
				w.WriteHeader(http.StatusNoContent)
				return
			}
			next.ServeHTTP(w, r)
		})
	}
}

// SecurityHeaders aplica cabeceras de proteccion a todas las respuestas.
func SecurityHeaders(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		header := w.Header()
		header.Set("X-Content-Type-Options", "nosniff")
		// SAMEORIGIN / 'self': la propia aplicación embebe la previsualización
		// del certificado en un iframe; el framing desde otros orígenes sigue
		// bloqueado.
		header.Set("X-Frame-Options", "SAMEORIGIN")
		header.Set("Referrer-Policy", "no-referrer")
		header.Set("Cross-Origin-Opener-Policy", "same-origin")
		header.Set("Cross-Origin-Resource-Policy", "same-site")
		header.Set("Permissions-Policy", "geolocation=(), microphone=(), camera=(self)")
		// La API solo devuelve datos; no debe ejecutar ni incrustar recursos
		// externos. 'unsafe-inline' de estilos: el certificado HTML lleva su
		// hoja embebida.
		header.Set("Content-Security-Policy",
			"default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'self'")
		next.ServeHTTP(w, r)
	})
}

// RateLimiter aplica un limite por IP mediante cubeta de tokens.
//
// Es una proteccion de primera linea dentro del proceso. La mitigacion de
// ataques distribuidos corresponde al proxy inverso.
type RateLimiter struct {
	mu       sync.Mutex
	buckets  map[string]*bucket
	rate     float64
	capacity float64
	now      func() time.Time
}

type bucket struct {
	tokens   float64
	lastSeen time.Time
}

// NewRateLimiter construye un limitador con la tasa y rafaga indicadas.
func NewRateLimiter(ratePerSecond, burst int) *RateLimiter {
	return &RateLimiter{
		buckets:  make(map[string]*bucket),
		rate:     float64(ratePerSecond),
		capacity: float64(burst),
		now:      time.Now,
	}
}

// Allow indica si la clave puede realizar una solicitud mas.
func (l *RateLimiter) Allow(key string) bool {
	l.mu.Lock()
	defer l.mu.Unlock()

	now := l.now()
	entry, exists := l.buckets[key]
	if !exists {
		l.buckets[key] = &bucket{tokens: l.capacity - 1, lastSeen: now}
		return true
	}

	elapsed := now.Sub(entry.lastSeen).Seconds()
	entry.tokens = min(l.capacity, entry.tokens+elapsed*l.rate)
	entry.lastSeen = now

	if entry.tokens < 1 {
		return false
	}
	entry.tokens--
	return true
}

// Middleware aplica el limite a cada solicitud.
func (l *RateLimiter) Middleware(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if !l.Allow(clientKey(r)) {
			w.Header().Set("Retry-After", "1")
			WriteProblem(w, r, http.StatusTooManyRequests, "demasiadas_solicitudes",
				"se excedio el limite de solicitudes; reintente en unos segundos")
			return
		}
		next.ServeHTTP(w, r)
	})
}

func clientKey(r *http.Request) string {
	host, _, found := strings.Cut(r.RemoteAddr, ":")
	if !found {
		return r.RemoteAddr
	}
	return host
}
