// Package httpadapter expone la consulta de la bitacora de auditoria.
package httpadapter

import (
	"net/http"
	"strconv"

	"github.com/go-chi/chi/v5"

	"context"

	"github.com/metrocal/platform/apps/api/internal/modules/auditlog/app"
	"github.com/metrocal/platform/apps/api/internal/platform/audit"
	"github.com/metrocal/platform/apps/api/internal/platform/httpx"
)

// Verifier comprueba la integridad de la cadena de la bitacora.
type Verifier interface {
	Verify(ctx context.Context) (audit.VerificationReport, error)
}

// Handler atiende las rutas de la bitacora.
type Handler struct {
	service  *app.Service
	verifier Verifier
}

// NewHandler construye el adaptador HTTP.
func NewHandler(service *app.Service, verifier Verifier) *Handler {
	return &Handler{service: service, verifier: verifier}
}

// Routes registra las rutas bajo `/v1/audit`. Son de solo lectura: cualquier
// rol autenticado (el auditor incluido) puede consultarlas y verificarlas.
func (h *Handler) Routes(r chi.Router) {
	r.Get("/v1/audit", h.list)
	r.Get("/v1/audit/verify", h.verify)
}

func (h *Handler) verify(w http.ResponseWriter, r *http.Request) {
	report, err := h.verifier.Verify(r.Context())
	if err != nil {
		httpx.WriteProblem(w, r, http.StatusInternalServerError, "error_interno",
			"no fue posible verificar la cadena")
		return
	}
	httpx.WriteJSON(w, r, http.StatusOK, report)
}

func (h *Handler) list(w http.ResponseWriter, r *http.Request) {
	query := r.URL.Query()
	limit, _ := strconv.ParseInt(query.Get("limit"), 10, 32)
	offset, _ := strconv.ParseInt(query.Get("offset"), 10, 32)
	events, err := h.service.List(
		r.Context(),
		query.Get("resource_type"),
		query.Get("resource_id"),
		int32(limit),
		int32(offset),
	)
	if err != nil {
		httpx.WriteProblem(w, r, http.StatusInternalServerError, "error_interno",
			"no fue posible consultar la bitacora")
		return
	}
	httpx.WriteJSON(w, r, http.StatusOK, map[string]any{"items": events})
}
