// Package logging configura el registro estructurado del servicio.
package logging

import (
	"log/slog"
	"os"
	"strings"
)

// New construye el logger JSON del proceso.
//
// Politica: nunca se registran contrasenas, tokens, cookies ni datos
// personales. Los valores sensibles se omiten en el punto de llamada.
func New(level string, environment string) *slog.Logger {
	options := &slog.HandlerOptions{
		Level:     parseLevel(level),
		AddSource: environment != "production",
	}
	return slog.New(slog.NewJSONHandler(os.Stdout, options))
}

func parseLevel(level string) slog.Level {
	switch strings.ToLower(strings.TrimSpace(level)) {
	case "debug":
		return slog.LevelDebug
	case "warn", "warning":
		return slog.LevelWarn
	case "error":
		return slog.LevelError
	default:
		return slog.LevelInfo
	}
}
