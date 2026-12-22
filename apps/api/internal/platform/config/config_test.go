package config_test

import (
	"strings"
	"testing"

	"github.com/metrocal/platform/apps/api/internal/platform/config"
)

func setValid(t *testing.T) {
	t.Helper()
	t.Setenv("DATABASE_URL", "postgres://u:p@localhost:5432/db?sslmode=disable")
	t.Setenv("ENGINE_INTERNAL_TOKEN", strings.Repeat("a", 40))
	t.Setenv("SESSION_SIGNING_KEY", strings.Repeat("b", 40))
}

func TestLoadAceptaUnaConfiguracionValida(t *testing.T) {
	setValid(t)
	t.Setenv("API_PORT", "9000")

	cfg, err := config.Load()
	if err != nil {
		t.Fatalf("no deberia fallar: %v", err)
	}
	if cfg.HTTP.Address() != "0.0.0.0:9000" {
		t.Fatalf("direccion inesperada: %s", cfg.HTTP.Address())
	}
	if cfg.Environment != config.Development {
		t.Fatalf("entorno inesperado: %s", cfg.Environment)
	}
}

func TestLoadExigeLosSecretosObligatorios(t *testing.T) {
	t.Setenv("DATABASE_URL", "")
	t.Setenv("ENGINE_INTERNAL_TOKEN", "")
	t.Setenv("SESSION_SIGNING_KEY", "")

	_, err := config.Load()
	if err == nil {
		t.Fatal("una configuracion sin secretos no debe aceptarse")
	}
	for _, expected := range []string{"DATABASE_URL", "ENGINE_INTERNAL_TOKEN", "SESSION_SIGNING_KEY"} {
		if !strings.Contains(err.Error(), expected) {
			t.Errorf("el error deberia mencionar %s: %v", expected, err)
		}
	}
}

func TestLoadRechazaSecretosDemasiadoCortos(t *testing.T) {
	setValid(t)
	t.Setenv("ENGINE_INTERNAL_TOKEN", "corto")

	if _, err := config.Load(); err == nil {
		t.Fatal("un token corto no debe aceptarse")
	}
}

func TestProduccionExigeCookiesSegurasYCorsExplicito(t *testing.T) {
	setValid(t)
	t.Setenv("METROCAL_ENV", "production")
	t.Setenv("SESSION_COOKIE_SECURE", "false")
	t.Setenv("API_CORS_ALLOWED_ORIGINS", "")

	_, err := config.Load()
	if err == nil {
		t.Fatal("produccion no debe aceptar cookies inseguras ni CORS vacio")
	}
	if !strings.Contains(err.Error(), "SESSION_COOKIE_SECURE") {
		t.Errorf("deberia exigir cookies seguras: %v", err)
	}
	if !strings.Contains(err.Error(), "API_CORS_ALLOWED_ORIGINS") {
		t.Errorf("deberia exigir origenes explicitos: %v", err)
	}
}

func TestProduccionRechazaComodinEnCors(t *testing.T) {
	setValid(t)
	t.Setenv("METROCAL_ENV", "production")
	t.Setenv("SESSION_COOKIE_SECURE", "true")
	t.Setenv("API_CORS_ALLOWED_ORIGINS", "*")

	_, err := config.Load()
	if err == nil || !strings.Contains(err.Error(), "comodin") {
		t.Fatalf("el comodin debe rechazarse en produccion: %v", err)
	}
}
