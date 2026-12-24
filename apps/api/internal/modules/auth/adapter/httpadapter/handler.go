// Package httpadapter expone la autenticacion por HTTP: inicio y cierre de
// sesion, identidad actual, arranque de la primera cuenta y el middleware
// que protege el resto de la API segun el rol.
package httpadapter

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"net/http"

	"github.com/go-chi/chi/v5"

	"github.com/metrocal/platform/apps/api/internal/modules/auth/app"
	"github.com/metrocal/platform/apps/api/internal/modules/auth/domain"
	"github.com/metrocal/platform/apps/api/internal/platform/httpx"
	"github.com/metrocal/platform/apps/api/internal/platform/identity"
)

// CookieName es la cookie de sesion de la plataforma.
const CookieName = "metrocal_session"

// Handler atiende las rutas de autenticacion.
type Handler struct {
	service      *app.Service
	cookieSecure bool
}

// NewHandler construye el adaptador HTTP.
func NewHandler(service *app.Service, cookieSecure bool) *Handler {
	return &Handler{service: service, cookieSecure: cookieSecure}
}

// Routes registra las rutas publicas del modulo bajo `/v1/auth`.
func (h *Handler) Routes(r chi.Router) {
	r.Route("/v1/auth", func(r chi.Router) {
		r.Post("/login", h.login)
		r.Post("/logout", h.logout)
		r.Post("/bootstrap", h.bootstrap)
		r.Get("/me", h.me)
		r.With(h.Middleware).Group(func(r chi.Router) {
			r.Post("/password", h.changeMyPassword)
			r.Get("/users", h.listUsers)
			r.Post("/users", h.createUser)
			r.Patch("/users/{id}/status", h.setUserStatus)
			r.Patch("/users/{id}/role", h.setUserRole)
			r.Post("/users/{id}/password", h.resetUserPassword)
		})
	})
}

type contextKey struct{}

// UserFrom recupera el usuario autenticado del contexto de la peticion.
func UserFrom(ctx context.Context) (domain.User, bool) {
	user, ok := ctx.Value(contextKey{}).(domain.User)
	return user, ok
}

// Middleware exige sesion valida y aplica la politica de roles del dominio.
func (h *Handler) Middleware(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		cookie, err := r.Cookie(CookieName)
		if err != nil || cookie.Value == "" {
			httpx.WriteProblem(w, r, http.StatusUnauthorized, "no_autenticado",
				"se requiere iniciar sesion")
			return
		}
		user, err := h.service.Identify(r.Context(), cookie.Value)
		if err != nil {
			httpx.WriteProblem(w, r, http.StatusUnauthorized, "sesion_invalida",
				"la sesion no es valida o expiro")
			return
		}
		if !domain.Authorize(user.Role, r.Method, r.URL.Path) {
			httpx.WriteProblem(w, r, http.StatusForbidden, "rol_insuficiente",
				"el rol de la cuenta no permite esta operacion")
			return
		}
		ctx := context.WithValue(r.Context(), contextKey{}, user)
		// La identidad auditable procede SIEMPRE de la sesion verificada.
		ctx = identity.WithPrincipal(ctx, identity.Principal{
			ID:    user.ID,
			Label: user.Email,
			Role:  string(user.Role),
		})
		next.ServeHTTP(w, r.WithContext(ctx))
	})
}

func (h *Handler) login(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Email    string `json:"email"`
		Password string `json:"password"`
	}
	if !decode(w, r, &body) {
		return
	}
	user, token, err := h.service.Login(r.Context(), body.Email, body.Password)
	if err != nil {
		httpx.WriteProblem(w, r, http.StatusUnauthorized, "credenciales_invalidas",
			"correo o contrasena incorrectos")
		return
	}
	h.setSession(w, token, int(app.TokenTTL.Seconds()))
	httpx.WriteJSON(w, r, http.StatusOK, user)
}

func (h *Handler) logout(w http.ResponseWriter, r *http.Request) {
	// La ficha se revoca en el servidor: limpiar la cookie no basta, porque
	// una copia robada seguiria siendo valida hasta expirar.
	if cookie, err := r.Cookie(CookieName); err == nil && cookie.Value != "" {
		if err := h.service.Revoke(r.Context(), cookie.Value); err != nil {
			httpx.WriteProblem(w, r, http.StatusInternalServerError, "error_interno",
				"no fue posible revocar la sesion")
			return
		}
	}
	h.setSession(w, "", -1)
	httpx.WriteJSON(w, r, http.StatusOK, map[string]string{"status": "sesion cerrada y revocada"})
}

func (h *Handler) me(w http.ResponseWriter, r *http.Request) {
	cookie, err := r.Cookie(CookieName)
	if err != nil || cookie.Value == "" {
		httpx.WriteProblem(w, r, http.StatusUnauthorized, "no_autenticado",
			"se requiere iniciar sesion")
		return
	}
	user, err := h.service.Identify(r.Context(), cookie.Value)
	if err != nil {
		httpx.WriteProblem(w, r, http.StatusUnauthorized, "sesion_invalida",
			"la sesion no es valida o expiro")
		return
	}
	httpx.WriteJSON(w, r, http.StatusOK, user)
}

func (h *Handler) bootstrap(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Email       string `json:"email"`
		Password    string `json:"password"`
		DisplayName string `json:"display_name"`
	}
	if !decode(w, r, &body) {
		return
	}
	user, err := h.service.Bootstrap(r.Context(), body.Email, body.Password, body.DisplayName)
	if errors.Is(err, domain.ErrAlreadyBootstrapped) {
		httpx.WriteProblem(w, r, http.StatusConflict, "ya_inicializada",
			"la plataforma ya tiene cuentas; use el inicio de sesion")
		return
	}
	if err != nil {
		httpx.WriteProblem(w, r, http.StatusUnprocessableEntity, "alta_invalida", err.Error())
		return
	}
	httpx.WriteJSON(w, r, http.StatusCreated, user)
}

func (h *Handler) listUsers(w http.ResponseWriter, r *http.Request) {
	users, err := h.service.ListUsers(r.Context())
	if err != nil {
		httpx.WriteProblem(w, r, http.StatusInternalServerError, "error_interno",
			"no fue posible listar las cuentas")
		return
	}
	httpx.WriteJSON(w, r, http.StatusOK, map[string]any{"items": users})
}

func (h *Handler) createUser(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Email       string `json:"email"`
		Password    string `json:"password"`
		DisplayName string `json:"display_name"`
		Role        string `json:"role"`
	}
	if !decode(w, r, &body) {
		return
	}
	user, err := h.service.CreateUser(
		r.Context(), body.Email, body.Password, body.DisplayName, domain.Role(body.Role),
	)
	if err != nil {
		httpx.WriteProblem(w, r, http.StatusUnprocessableEntity, "alta_invalida", err.Error())
		return
	}
	httpx.WriteJSON(w, r, http.StatusCreated, user)
}

// setUserStatus activa o desactiva una cuenta (solo administración).
func (h *Handler) setUserStatus(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Active bool `json:"active"`
	}
	if !decode(w, r, &body) {
		return
	}
	principal, _ := identity.FromContext(r.Context())
	user, err := h.service.SetUserStatus(r.Context(), principal.ID, chi.URLParam(r, "id"), body.Active)
	if err != nil {
		httpx.WriteProblem(w, r, http.StatusUnprocessableEntity, "estado_invalido", err.Error())
		return
	}
	httpx.WriteJSON(w, r, http.StatusOK, user)
}

// setUserRole cambia el rol de una cuenta (solo administración).
func (h *Handler) setUserRole(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Role string `json:"role"`
	}
	if !decode(w, r, &body) {
		return
	}
	principal, _ := identity.FromContext(r.Context())
	user, err := h.service.SetUserRole(r.Context(), principal.ID, chi.URLParam(r, "id"), domain.Role(body.Role))
	if err != nil {
		httpx.WriteProblem(w, r, http.StatusUnprocessableEntity, "rol_invalido", err.Error())
		return
	}
	httpx.WriteJSON(w, r, http.StatusOK, user)
}

// resetUserPassword fija una contraseña nueva (solo administración).
func (h *Handler) resetUserPassword(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Password string `json:"password"`
	}
	if !decode(w, r, &body) {
		return
	}
	user, err := h.service.ResetUserPassword(r.Context(), chi.URLParam(r, "id"), body.Password)
	if err != nil {
		httpx.WriteProblem(w, r, http.StatusUnprocessableEntity, "contrasena_invalida", err.Error())
		return
	}
	httpx.WriteJSON(w, r, http.StatusOK, user)
}

// changeMyPassword cambia la contraseña de la cuenta autenticada.
func (h *Handler) changeMyPassword(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Current string `json:"current"`
		Next    string `json:"next"`
	}
	if !decode(w, r, &body) {
		return
	}
	principal, _ := identity.FromContext(r.Context())
	user, err := h.service.ChangeMyPassword(r.Context(), principal.ID, body.Current, body.Next)
	if err != nil {
		httpx.WriteProblem(w, r, http.StatusUnprocessableEntity, "contrasena_invalida", err.Error())
		return
	}
	httpx.WriteJSON(w, r, http.StatusOK, user)
}

func (h *Handler) setSession(w http.ResponseWriter, token string, maxAge int) {
	http.SetCookie(w, &http.Cookie{
		Name:     CookieName,
		Value:    token,
		Path:     "/",
		MaxAge:   maxAge,
		HttpOnly: true,
		Secure:   h.cookieSecure,
		SameSite: http.SameSiteLaxMode,
	})
}

// maxBodyBytes acota el cuerpo aceptado en las rutas de autenticacion.
const maxBodyBytes = 1 << 16

func decode[T any](w http.ResponseWriter, r *http.Request, target *T) bool {
	decoder := json.NewDecoder(io.LimitReader(r.Body, maxBodyBytes))
	decoder.DisallowUnknownFields()
	if err := decoder.Decode(target); err != nil {
		httpx.WriteProblem(w, r, http.StatusBadRequest, "solicitud_invalida", err.Error())
		return false
	}
	return true
}
