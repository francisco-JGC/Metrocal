package httpx_test

import (
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/metrocal/platform/apps/api/internal/platform/httpx"
)

func okHandler() http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(http.StatusOK)
	})
}

func TestCorrelationIDIsGeneratedWhenMissing(t *testing.T) {
	var observed string
	handler := httpx.WithCorrelationID(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		observed = httpx.CorrelationID(r.Context())
	}))

	rec := httptest.NewRecorder()
	handler.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/", nil))

	if observed == "" {
		t.Fatal("deberia generarse un identificador de correlacion")
	}
	if rec.Header().Get(httpx.HeaderCorrelationID) != observed {
		t.Fatal("el identificador debe devolverse en la cabecera")
	}
}

func TestCorrelationIDRejectsDangerousValues(t *testing.T) {
	var observed string
	handler := httpx.WithCorrelationID(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		observed = httpx.CorrelationID(r.Context())
	}))

	req := httptest.NewRequest(http.MethodGet, "/", nil)
	// Un valor con salto de linea permitiria inyectar entradas falsas en el log.
	req.Header.Set(httpx.HeaderCorrelationID, "abc\ndef")
	handler.ServeHTTP(httptest.NewRecorder(), req)

	if observed == "abc\ndef" {
		t.Fatal("no debe aceptarse un identificador con caracteres de control")
	}
}

func TestCORSOnlyAllowsDeclaredOrigins(t *testing.T) {
	handler := httpx.CORS([]string{"https://app.metrocal.local"})(okHandler())

	allowed := httptest.NewRequest(http.MethodGet, "/", nil)
	allowed.Header.Set("Origin", "https://app.metrocal.local")
	rec := httptest.NewRecorder()
	handler.ServeHTTP(rec, allowed)
	if rec.Header().Get("Access-Control-Allow-Origin") != "https://app.metrocal.local" {
		t.Fatal("el origen declarado deberia permitirse")
	}

	denied := httptest.NewRequest(http.MethodGet, "/", nil)
	denied.Header.Set("Origin", "https://atacante.example")
	rec = httptest.NewRecorder()
	handler.ServeHTTP(rec, denied)
	if rec.Header().Get("Access-Control-Allow-Origin") != "" {
		t.Fatal("un origen no declarado no debe permitirse")
	}
}

func TestSecurityHeadersAreAlwaysApplied(t *testing.T) {
	rec := httptest.NewRecorder()
	httpx.SecurityHeaders(okHandler()).ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/", nil))

	expected := map[string]string{
		"X-Content-Type-Options": "nosniff",
		// SAMEORIGIN: la aplicación embebe la previsualización del
		// certificado; el framing externo sigue bloqueado.
		"X-Frame-Options": "SAMEORIGIN",
		"Referrer-Policy": "no-referrer",
	}
	for header, value := range expected {
		if got := rec.Header().Get(header); got != value {
			t.Errorf("%s = %q, se esperaba %q", header, got, value)
		}
	}
}

func TestRateLimiterBlocksAfterTheBurstIsExhausted(t *testing.T) {
	limiter := httpx.NewRateLimiter(1, 2)
	handler := limiter.Middleware(okHandler())

	statuses := make([]int, 0, 3)
	for range 3 {
		req := httptest.NewRequest(http.MethodGet, "/", nil)
		req.RemoteAddr = "10.0.0.1:1234"
		rec := httptest.NewRecorder()
		handler.ServeHTTP(rec, req)
		statuses = append(statuses, rec.Code)
	}

	if statuses[0] != http.StatusOK || statuses[1] != http.StatusOK {
		t.Fatalf("las primeras solicitudes deberian pasar: %v", statuses)
	}
	if statuses[2] != http.StatusTooManyRequests {
		t.Fatalf("la tercera solicitud deberia limitarse: %v", statuses)
	}
}

func TestProblemUsesTheNormalizedMediaType(t *testing.T) {
	rec := httptest.NewRecorder()
	req := httptest.NewRequest(http.MethodGet, "/ruta", nil)
	httpx.WriteProblem(rec, req, http.StatusBadRequest, "solicitud_invalida", "falta un campo")

	if got := rec.Header().Get("Content-Type"); got != httpx.ContentTypeProblem {
		t.Fatalf("tipo de medio inesperado: %s", got)
	}
	if rec.Code != http.StatusBadRequest {
		t.Fatalf("codigo inesperado: %d", rec.Code)
	}
}
