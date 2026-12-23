package httpadapter

import (
	"net/http"

	"github.com/go-chi/chi/v5"

	"github.com/metrocal/platform/apps/api/internal/modules/methods/app"
	"github.com/metrocal/platform/apps/api/internal/platform/httpx"
)

// templateRoutes registra la biblioteca de plantillas de subproceso (ADR 0014).
func (h *Handler) templateRoutes(r chi.Router) {
	r.Route("/v1/templates", func(r chi.Router) {
		r.Get("/", h.listTemplates)
		r.Post("/", h.extractTemplate)
		r.Get("/{id}", h.getTemplate)
	})
}

// listTemplates devuelve la biblioteca de la instalación.
func (h *Handler) listTemplates(w http.ResponseWriter, r *http.Request) {
	templates, err := h.service.ListTemplates(r.Context())
	if err != nil {
		fail(w, r, err)
		return
	}
	httpx.WriteJSON(w, r, http.StatusOK, map[string]any{"items": templates})
}

// getTemplate devuelve una plantilla con su contenido completo.
func (h *Handler) getTemplate(w http.ResponseWriter, r *http.Request) {
	template, err := h.service.GetTemplate(r.Context(), chi.URLParam(r, "id"))
	if err != nil {
		fail(w, r, err)
		return
	}
	httpx.WriteJSON(w, r, http.StatusOK, template)
}

// extractTemplate congela una plantilla desde una versión existente.
func (h *Handler) extractTemplate(w http.ResponseWriter, r *http.Request) {
	var request app.ExtractTemplateRequest
	if !decode(w, r, &request) {
		return
	}
	template, err := h.service.ExtractTemplate(r.Context(), request)
	if err != nil {
		fail(w, r, err)
		return
	}
	httpx.WriteJSON(w, r, http.StatusCreated, template)
}

// applyTemplate inserta una plantilla en una versión borrador.
func (h *Handler) applyTemplate(w http.ResponseWriter, r *http.Request) {
	var request struct {
		TemplateID string `json:"template_id"`
	}
	if !decode(w, r, &request) {
		return
	}
	result, err := h.service.ApplyTemplate(r.Context(), chi.URLParam(r, "id"), request.TemplateID)
	if err != nil {
		fail(w, r, err)
		return
	}
	httpx.WriteJSON(w, r, http.StatusOK, result)
}
