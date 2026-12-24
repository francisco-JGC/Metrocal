// Package httpadapter expone el catálogo de clientes por HTTP.
package httpadapter

import (
	"encoding/json"
	"errors"
	"io"
	"log/slog"
	"net/http"

	"github.com/go-chi/chi/v5"

	"github.com/metrocal/platform/apps/api/internal/modules/clients/app"
	"github.com/metrocal/platform/apps/api/internal/modules/clients/domain"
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

// Routes registra las rutas del módulo bajo `/v1/clients`.
func (h *Handler) Routes(r chi.Router) {
	r.Route("/v1/clients", func(r chi.Router) {
		r.Get("/", h.list)
		r.Post("/", h.create)
		r.Get("/{id}", h.get)
		r.Put("/{id}", h.update)
		r.Patch("/{id}/status", h.setStatus)
	})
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
		httpx.WriteProblem(w, r, http.StatusNotFound, "no_encontrado", "el cliente no existe")
	case errors.Is(err, domain.ErrInvalid):
		httpx.WriteProblem(w, r, http.StatusUnprocessableEntity, "cliente_invalido", err.Error())
	default:
		// La causa real queda en el log del servidor; al cliente solo el
		// problema genérico (sin internals).
		slog.ErrorContext(r.Context(), "error interno", "error", err.Error())
		httpx.WriteProblem(w, r, http.StatusInternalServerError, "error_interno",
			"no fue posible completar la operación")
	}
}

func (h *Handler) list(w http.ResponseWriter, r *http.Request) {
	clients, err := h.service.List(r.Context())
	if err != nil {
		fail(w, r, err)
		return
	}
	httpx.WriteJSON(w, r, http.StatusOK, map[string]any{"items": clients})
}

func (h *Handler) get(w http.ResponseWriter, r *http.Request) {
	client, err := h.service.Get(r.Context(), chi.URLParam(r, "id"))
	if err != nil {
		fail(w, r, err)
		return
	}
	httpx.WriteJSON(w, r, http.StatusOK, client)
}

// clientBody es el contrato de alta/edición: solo los datos de contacto.
type clientBody struct {
	CompanyName string `json:"company_name"`
	ContactName string `json:"contact_name"`
	Email       string `json:"email"`
	Phone       string `json:"phone"`
	Address     string `json:"address"`
}

func (b clientBody) toDomain() domain.Client {
	return domain.Client{
		CompanyName: b.CompanyName,
		ContactName: b.ContactName,
		Email:       b.Email,
		Phone:       b.Phone,
		Address:     b.Address,
	}
}

func (h *Handler) create(w http.ResponseWriter, r *http.Request) {
	var body clientBody
	if !decode(w, r, &body) {
		return
	}
	client, err := h.service.Create(r.Context(), body.toDomain())
	if err != nil {
		fail(w, r, err)
		return
	}
	httpx.WriteJSON(w, r, http.StatusCreated, client)
}

func (h *Handler) update(w http.ResponseWriter, r *http.Request) {
	var body clientBody
	if !decode(w, r, &body) {
		return
	}
	client := body.toDomain()
	client.ID = chi.URLParam(r, "id")
	updated, err := h.service.Update(r.Context(), client)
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
	client, err := h.service.SetStatus(r.Context(), chi.URLParam(r, "id"), body.Active)
	if err != nil {
		fail(w, r, err)
		return
	}
	httpx.WriteJSON(w, r, http.StatusOK, client)
}
