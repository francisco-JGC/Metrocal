// Package httpadapter expone el catálogo de patrones por HTTP.
package httpadapter

import (
	"encoding/json"
	"errors"
	"io"
	"log/slog"
	"net/http"

	"github.com/go-chi/chi/v5"

	"github.com/metrocal/platform/apps/api/internal/modules/patterns/app"
	"github.com/metrocal/platform/apps/api/internal/modules/patterns/domain"
	"github.com/metrocal/platform/apps/api/internal/platform/httpx"
)

const maxBodyBytes = 1 << 20

// Handler adapta los casos de uso al transporte HTTP.
type Handler struct {
	service *app.Service
}

// NewHandler construye el adaptador.
func NewHandler(service *app.Service) *Handler {
	return &Handler{service: service}
}

// Routes registra las rutas del catálogo. La lista cuelga del método (el
// catálogo se aísla por método); las mutaciones puntuales van por id.
func (h *Handler) Routes(r chi.Router) {
	r.Get("/v1/methods/{code}/patterns", h.list)
	r.Post("/v1/methods/{code}/patterns", h.create)
	r.Put("/v1/patterns/{id}", h.update)
	r.Patch("/v1/patterns/{id}/status", h.setStatus)
}

func decode[T any](w http.ResponseWriter, r *http.Request, target *T) bool {
	decoder := json.NewDecoder(io.LimitReader(r.Body, maxBodyBytes))
	decoder.DisallowUnknownFields()
	if err := decoder.Decode(target); err != nil {
		httpx.WriteProblem(w, r, http.StatusBadRequest, "solicitud_invalida", err.Error())
		return false
	}
	return true
}

func fail(w http.ResponseWriter, r *http.Request, err error) {
	switch {
	case errors.Is(err, domain.ErrNotFound):
		httpx.WriteProblem(w, r, http.StatusNotFound, "no_encontrado", "el patrón no existe")
	case errors.Is(err, domain.ErrDuplicate):
		httpx.WriteProblem(w, r, http.StatusConflict, "patron_duplicado",
			"ya existe un patrón con ese código en el método")
	case errors.Is(err, domain.ErrInvalid):
		httpx.WriteProblem(w, r, http.StatusUnprocessableEntity, "patron_invalido", err.Error())
	default:
		slog.ErrorContext(r.Context(), "error interno", "error", err.Error())
		httpx.WriteProblem(w, r, http.StatusInternalServerError, "error_interno",
			"no fue posible completar la operación")
	}
}

// patternBody es el contrato de alta/edición de un patrón.
type patternBody struct {
	Equipment       string `json:"equipment"`
	Code            string `json:"code"`
	Brand           string `json:"brand"`
	Traceability    string `json:"traceability"`
	Certificate     string `json:"certificate"`
	UsageType       string `json:"usage_type"`
	NextCalibration string `json:"next_calibration"`
}

func (b patternBody) toDomain() domain.Pattern {
	return domain.Pattern{
		Equipment:       b.Equipment,
		Code:            b.Code,
		Brand:           b.Brand,
		Traceability:    b.Traceability,
		Certificate:     b.Certificate,
		UsageType:       b.UsageType,
		NextCalibration: b.NextCalibration,
	}
}

func (h *Handler) list(w http.ResponseWriter, r *http.Request) {
	patterns, err := h.service.ListByMethod(r.Context(), chi.URLParam(r, "code"))
	if err != nil {
		fail(w, r, err)
		return
	}
	httpx.WriteJSON(w, r, http.StatusOK, map[string]any{"items": patterns})
}

func (h *Handler) create(w http.ResponseWriter, r *http.Request) {
	var body patternBody
	if !decode(w, r, &body) {
		return
	}
	pattern := body.toDomain()
	pattern.MethodCode = chi.URLParam(r, "code")
	created, err := h.service.Create(r.Context(), pattern)
	if err != nil {
		fail(w, r, err)
		return
	}
	httpx.WriteJSON(w, r, http.StatusCreated, created)
}

func (h *Handler) update(w http.ResponseWriter, r *http.Request) {
	var body patternBody
	if !decode(w, r, &body) {
		return
	}
	pattern := body.toDomain()
	pattern.ID = chi.URLParam(r, "id")
	updated, err := h.service.Update(r.Context(), pattern)
	if err != nil {
		fail(w, r, err)
		return
	}
	httpx.WriteJSON(w, r, http.StatusOK, updated)
}

func (h *Handler) setStatus(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Active bool `json:"active"`
	}
	if !decode(w, r, &body) {
		return
	}
	pattern, err := h.service.SetStatus(r.Context(), chi.URLParam(r, "id"), body.Active)
	if err != nil {
		fail(w, r, err)
		return
	}
	httpx.WriteJSON(w, r, http.StatusOK, pattern)
}
