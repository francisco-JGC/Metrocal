// Package httpx contiene utilidades de transporte HTTP compartidas: respuestas
// de error normalizadas, middleware y correlacion de solicitudes.
//
// No contiene reglas de negocio: es un adaptador de entrada.
package httpx

import (
	"encoding/json"
	"log/slog"
	"net/http"
)

// ContentTypeProblem es el tipo de medio de RFC 9457.
const ContentTypeProblem = "application/problem+json"

// FieldError describe un problema de validacion en un campo concreto.
type FieldError struct {
	Field   string `json:"field"`
	Message string `json:"message"`
}

// Problem es la representacion de un error segun RFC 9457.
//
// Nunca debe incluir detalles internos (trazas, SQL, secretos): el detalle
// tecnico va al log, correlacionado por CorrelationID.
type Problem struct {
	Type          string       `json:"type"`
	Title         string       `json:"title"`
	Status        int          `json:"status"`
	Detail        string       `json:"detail,omitempty"`
	Instance      string       `json:"instance,omitempty"`
	CorrelationID string       `json:"correlation_id,omitempty"`
	Errors        []FieldError `json:"errors,omitempty"`
}

// WriteProblem escribe un error normalizado.
func WriteProblem(w http.ResponseWriter, r *http.Request, status int, title, detail string, fields ...FieldError) {
	problem := Problem{
		Type:          "https://metrocal.local/problems/" + title,
		Title:         title,
		Status:        status,
		Detail:        detail,
		Instance:      r.URL.Path,
		CorrelationID: CorrelationID(r.Context()),
		Errors:        fields,
	}

	w.Header().Set("Content-Type", ContentTypeProblem)
	w.WriteHeader(status)
	if err := json.NewEncoder(w).Encode(problem); err != nil {
		slog.ErrorContext(r.Context(), "no fue posible escribir la respuesta de error",
			slog.String("error", err.Error()))
	}
}

// WriteJSON escribe una respuesta correcta en JSON.
func WriteJSON(w http.ResponseWriter, r *http.Request, status int, payload any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(status)
	if payload == nil {
		return
	}
	if err := json.NewEncoder(w).Encode(payload); err != nil {
		slog.ErrorContext(r.Context(), "no fue posible escribir la respuesta",
			slog.String("error", err.Error()))
	}
}
