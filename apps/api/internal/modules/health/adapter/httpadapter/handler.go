// Package httpadapter expone el modulo de salud por HTTP.
package httpadapter

import (
	"net/http"

	"github.com/go-chi/chi/v5"

	"github.com/metrocal/platform/apps/api/internal/modules/health/app"
	"github.com/metrocal/platform/apps/api/internal/modules/health/domain"
	"github.com/metrocal/platform/apps/api/internal/platform/httpx"
)

// Handler adapta el caso de uso de salud al transporte HTTP.
type Handler struct {
	service *app.Service
}

// NewHandler construye el adaptador.
func NewHandler(service *app.Service) *Handler {
	return &Handler{service: service}
}

// Routes registra las rutas del modulo.
//
// Las sondas no exigen autenticacion porque las consulta el orquestador, pero
// no revelan informacion sensible: solo estados y latencias agregadas.
func (h *Handler) Routes(r chi.Router) {
	r.Get("/healthz", h.liveness)
	r.Get("/readyz", h.readiness)
}

func (h *Handler) liveness(w http.ResponseWriter, r *http.Request) {
	httpx.WriteJSON(w, r, http.StatusOK, h.service.Liveness())
}

func (h *Handler) readiness(w http.ResponseWriter, r *http.Request) {
	report := h.service.Readiness(r.Context())

	status := http.StatusOK
	if report.Status == domain.StatusDown {
		status = http.StatusServiceUnavailable
	}
	httpx.WriteJSON(w, r, status, report)
}
