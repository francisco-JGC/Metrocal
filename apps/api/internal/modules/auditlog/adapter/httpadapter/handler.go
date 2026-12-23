// Package httpadapter expone la consulta de la bitacora de auditoria.
package httpadapter

import (
	"net/http"
	"strconv"

	"github.com/go-chi/chi/v5"

	"github.com/metrocal/platform/apps/api/internal/modules/auditlog/app"
	"github.com/metrocal/platform/apps/api/internal/platform/httpx"
)

// Handler atiende las rutas de la bitacora.
type Handler struct {
	service *app.Service
}

// NewHandler construye el adaptador HTTP.
func NewHandler(service *app.Service) *Handler {
	return &Handler{service: service}
}

// Routes registra las rutas bajo `/v1/audit`. Son de solo lectura: cualquier
// rol autenticado (el auditor incluido) puede consultarlas.
func (h *Handler) Routes(r chi.Router) {
	r.Get("/v1/audit", h.list)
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
