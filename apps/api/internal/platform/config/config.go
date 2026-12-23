// Package config carga y valida la configuracion del proceso desde el entorno.
//
// La configuracion se valida al arrancar: un despliegue mal configurado debe
// fallar de inmediato y no quedar en un estado inseguro.
package config

import (
	"errors"
	"fmt"
	"os"
	"strconv"
	"strings"
	"time"
)

// Environment identifica el entorno de ejecucion.
type Environment string

// Entornos reconocidos.
const (
	Development Environment = "development"
	Staging     Environment = "staging"
	Production  Environment = "production"
)

// IsProduction indica si aplican las restricciones de produccion.
func (e Environment) IsProduction() bool { return e == Production }

// Config es la configuracion efectiva del servicio.
type Config struct {
	Environment Environment
	LogLevel    string

	HTTP     HTTPConfig
	Database DatabaseConfig
	Engine   EngineConfig
	PDF      PDFConfig
	Session  SessionConfig
}

// HTTPConfig describe el transporte HTTP publico.
type HTTPConfig struct {
	Host            string
	Port            int
	ReadTimeout     time.Duration
	WriteTimeout    time.Duration
	ShutdownTimeout time.Duration
	AllowedOrigins  []string
	RateLimitRPS    int
	RateLimitBurst  int
}

// Address devuelve la direccion de escucha.
func (h HTTPConfig) Address() string { return fmt.Sprintf("%s:%d", h.Host, h.Port) }

// DatabaseConfig describe la conexion a PostgreSQL.
type DatabaseConfig struct {
	URL      string
	MaxConns int32
	MinConns int32
}

// EngineConfig describe la interfaz interna con el motor de calculo.
type EngineConfig struct {
	BaseURL string
	Token   string
	Timeout time.Duration
}

// PDFConfig describe el servicio interno de conversion a PDF.
type PDFConfig struct {
	BaseURL string
	Token   string
}

// SessionConfig describe la gestion de sesiones.
type SessionConfig struct {
	SigningKey   string
	CookieName   string
	CookieSecure bool
	SameSite     string
	TTL          time.Duration
	CSRFCookie   string
}

// Load lee la configuracion del entorno y la valida.
func Load() (Config, error) {
	cfg := Config{
		Environment: Environment(env("METROCAL_ENV", string(Development))),
		LogLevel:    env("LOG_LEVEL", "info"),
		HTTP: HTTPConfig{
			Host:            env("API_HOST", "0.0.0.0"),
			Port:            envInt("API_PORT", 8080),
			ReadTimeout:     envDuration("API_READ_TIMEOUT", 15*time.Second),
			WriteTimeout:    envDuration("API_WRITE_TIMEOUT", 30*time.Second),
			ShutdownTimeout: envDuration("API_SHUTDOWN_TIMEOUT", 20*time.Second),
			AllowedOrigins:  envList("API_CORS_ALLOWED_ORIGINS"),
			RateLimitRPS:    envInt("API_RATE_LIMIT_RPS", 20),
			RateLimitBurst:  envInt("API_RATE_LIMIT_BURST", 40),
		},
		Database: DatabaseConfig{
			URL:      os.Getenv("DATABASE_URL"),
			MaxConns: int32(envInt("DATABASE_MAX_CONNS", 10)),
			MinConns: int32(envInt("DATABASE_MIN_CONNS", 2)),
		},
		Engine: EngineConfig{
			BaseURL: env("ENGINE_BASE_URL", "http://engine:9090"),
			Token:   os.Getenv("ENGINE_INTERNAL_TOKEN"),
			Timeout: envDuration("ENGINE_REQUEST_TIMEOUT", 30*time.Second),
		},
		PDF: PDFConfig{
			BaseURL: env("PDF_BASE_URL", "http://pdf:9300"),
			Token:   os.Getenv("PDF_INTERNAL_TOKEN"),
		},
		Session: SessionConfig{
			SigningKey:   os.Getenv("SESSION_SIGNING_KEY"),
			CookieName:   env("SESSION_COOKIE_NAME", "metrocal_session"),
			CookieSecure: envBool("SESSION_COOKIE_SECURE", true),
			SameSite:     env("SESSION_COOKIE_SAMESITE", "lax"),
			TTL:          envDuration("SESSION_TTL", 8*time.Hour),
			CSRFCookie:   env("CSRF_COOKIE_NAME", "metrocal_csrf"),
		},
	}

	return cfg, cfg.validate()
}

func (c Config) validate() error {
	var problems []string

	switch c.Environment {
	case Development, Staging, Production:
	default:
		problems = append(problems, fmt.Sprintf("METROCAL_ENV invalido: %q", c.Environment))
	}
	if c.Database.URL == "" {
		problems = append(problems, "DATABASE_URL es obligatoria")
	}
	if c.Engine.Token == "" {
		problems = append(problems, "ENGINE_INTERNAL_TOKEN es obligatorio")
	} else if len(c.Engine.Token) < 32 {
		problems = append(problems, "ENGINE_INTERNAL_TOKEN debe tener al menos 32 caracteres")
	}
	if len(c.Session.SigningKey) < 32 {
		problems = append(problems, "SESSION_SIGNING_KEY debe tener al menos 32 caracteres")
	}
	if c.HTTP.Port <= 0 || c.HTTP.Port > 65535 {
		problems = append(problems, "API_PORT fuera de rango")
	}

	// En produccion no se admiten configuraciones permisivas por descuido.
	if c.Environment.IsProduction() {
		if !c.Session.CookieSecure {
			problems = append(problems, "SESSION_COOKIE_SECURE debe ser true en produccion")
		}
		if len(c.HTTP.AllowedOrigins) == 0 {
			problems = append(problems, "API_CORS_ALLOWED_ORIGINS es obligatoria en produccion")
		}
		for _, origin := range c.HTTP.AllowedOrigins {
			if origin == "*" {
				problems = append(problems, "API_CORS_ALLOWED_ORIGINS no admite comodin en produccion")
			}
		}
	}

	if len(problems) > 0 {
		return fmt.Errorf("configuracion invalida: %s", strings.Join(problems, "; "))
	}
	return nil
}

// ErrMissing indica la ausencia de una variable obligatoria.
var ErrMissing = errors.New("variable de entorno obligatoria ausente")

func env(key, fallback string) string {
	if value := os.Getenv(key); value != "" {
		return value
	}
	return fallback
}

func envInt(key string, fallback int) int {
	value, err := strconv.Atoi(os.Getenv(key))
	if err != nil {
		return fallback
	}
	return value
}

func envBool(key string, fallback bool) bool {
	value, err := strconv.ParseBool(os.Getenv(key))
	if err != nil {
		return fallback
	}
	return value
}

func envDuration(key string, fallback time.Duration) time.Duration {
	value, err := time.ParseDuration(os.Getenv(key))
	if err != nil {
		return fallback
	}
	return value
}

func envList(key string) []string {
	raw := os.Getenv(key)
	if strings.TrimSpace(raw) == "" {
		return nil
	}
	parts := strings.Split(raw, ",")
	out := make([]string, 0, len(parts))
	for _, part := range parts {
		if trimmed := strings.TrimSpace(part); trimmed != "" {
			out = append(out, trimmed)
		}
	}
	return out
}
