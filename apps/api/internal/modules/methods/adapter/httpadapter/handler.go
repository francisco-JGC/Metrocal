// Package httpadapter expone la configuración y ejecución de métodos por HTTP.
package httpadapter

import (
	"encoding/json"
	"errors"
	"io"
	"log/slog"
	"net/http"
	"strconv"

	"github.com/go-chi/chi/v5"

	"github.com/metrocal/platform/apps/api/internal/modules/methods/app"
	"github.com/metrocal/platform/apps/api/internal/modules/methods/domain"
	"github.com/metrocal/platform/apps/api/internal/platform/httpx"
)

// Tamaño máximo de un cuerpo de configuración. Una definición completa de
// método con sus tablas puede ser grande, pero no ilimitada.
const maxBodyBytes = 8 << 20

// Handler adapta los casos de uso al transporte HTTP.
type Handler struct {
	service *app.Service
}

// NewHandler construye el adaptador.
func NewHandler(service *app.Service) *Handler {
	return &Handler{service: service}
}

// Routes registra las rutas del módulo bajo `/v1`.
func (h *Handler) Routes(r chi.Router) {
	r.Route("/v1/methods", func(r chi.Router) {
		r.Get("/", h.listMethods)
		r.Post("/", h.createMethod)
		r.Get("/{code}", h.getMethod)
		r.Get("/{code}/versions", h.listVersions)
	})
	r.Route("/v1/versions", func(r chi.Router) {
		r.Post("/", h.createVersion)
		r.Get("/{id}", h.getDefinition)
		r.Post("/{id}/clone", h.cloneVersion)
		r.Post("/{id}/status", h.setStatus)
		r.Post("/{id}/validate", h.validate)
		r.Get("/{id}/variables", h.listVariables)
		r.Put("/{id}/variables", h.upsertVariable)
		r.Delete("/{id}/variables/{key}", h.deleteVariable)
		r.Get("/{id}/variables/{key}/impact", h.impact)
		r.Put("/{id}/reference-tables", h.upsertTable)
		r.Post("/{id}/calculable-patterns", h.createCalculablePattern)
		r.Post("/{id}/ambient-patterns", h.createAmbientPattern)
		r.Put("/{id}/blocks", h.upsertBlock)
		r.Delete("/{id}/blocks/{name}", h.deleteBlock)
		r.Post("/{id}/preview", h.previewFormula)
		r.Get("/{id}/certificate-profiles", h.listCertificateProfiles)
		r.Put("/{id}/certificate-profiles", h.upsertCertificateProfile)
		r.Put("/{id}/sections", h.upsertSection)
		r.Post("/{id}/apply-template", h.applyTemplate)
		r.Get("/{id}/runs", h.listRuns)
	})
	r.Route("/v1/certificate-drafts", func(r chi.Router) {
		r.Get("/{id}/pdf", h.downloadCertificatePDF)
	})
	r.Route("/v1/sessions", func(r chi.Router) {
		r.Get("/", h.listSessions)
		r.Post("/", h.createSession)
		r.Get("/{id}", h.getSession)
		r.Put("/{id}/inputs", h.saveInputs)
		r.Get("/{id}/runs", h.listSessionRuns)
		r.Post("/{id}/review", h.reviewSession)
		r.Post("/{id}/execute", h.executeSession)
	})
	r.Route("/v1/runs", func(r chi.Router) {
		r.Post("/laboratory", h.executeLaboratory)
		r.Get("/{id}", h.getRun)
		r.Get("/compare", h.compare)
		r.Get("/{id}/certificate", h.certificateHTML)
		r.Get("/{id}/export", h.exportRun)
		r.Post("/{id}/certificate-drafts/generate", h.generateCertificatePDF)
		r.Get("/{id}/certificate-drafts", h.listDrafts)
		r.Post("/{id}/certificate-drafts", h.registerDraft)
	})
	h.templateRoutes(r)
	r.Get("/v1/catalog/functions", h.functionCatalog)
}

// listSessionRuns devuelve las ejecuciones de una sesión (sin traza).
func (h *Handler) listSessionRuns(w http.ResponseWriter, r *http.Request) {
	runs, err := h.service.ListSessionRuns(r.Context(), chi.URLParam(r, "id"))
	if err != nil {
		fail(w, r, err)
		return
	}
	httpx.WriteJSON(w, r, http.StatusOK, map[string]any{"items": runs})
}

// reviewSession marca la sesión revisada (solo metrólogo o administrador).
func (h *Handler) reviewSession(w http.ResponseWriter, r *http.Request) {
	session, err := h.service.ReviewSession(r.Context(), chi.URLParam(r, "id"))
	if err != nil {
		fail(w, r, err)
		return
	}
	httpx.WriteJSON(w, r, http.StatusOK, session)
}

// decode lee el cuerpo con un límite y rechaza campos desconocidos.
func decode[T any](w http.ResponseWriter, r *http.Request, target *T) bool {
	decoder := json.NewDecoder(io.LimitReader(r.Body, maxBodyBytes))
	decoder.DisallowUnknownFields()
	if err := decoder.Decode(target); err != nil {
		httpx.WriteProblem(w, r, http.StatusBadRequest, "solicitud_invalida", err.Error())
		return false
	}
	return true
}

// fail traduce los errores del dominio a respuestas HTTP.
func fail(w http.ResponseWriter, r *http.Request, err error) {
	switch {
	case errors.Is(err, domain.ErrNotFound):
		httpx.WriteProblem(w, r, http.StatusNotFound, "no_encontrado", "el recurso no existe")
	case errors.Is(err, domain.ErrVersionApproved):
		httpx.WriteProblem(w, r, http.StatusConflict, "version_inmutable", err.Error())
	case errors.Is(err, domain.ErrVariableInUse):
		httpx.WriteProblem(w, r, http.StatusConflict, "variable_en_uso", err.Error())
	case errors.Is(err, domain.ErrTemplateConflict):
		httpx.WriteProblem(w, r, http.StatusConflict, "plantilla_en_conflicto", err.Error())
	case errors.Is(err, domain.ErrConflict):
		httpx.WriteProblem(w, r, http.StatusConflict, "conflicto_de_concurrencia", err.Error())
	case errors.Is(err, domain.ErrInvalidPattern):
		httpx.WriteProblem(w, r, http.StatusUnprocessableEntity, "patron_invalido", err.Error())
	case errors.Is(err, domain.ErrInvalidKey):
		httpx.WriteProblem(w, r, http.StatusUnprocessableEntity, "definicion_invalida", err.Error())
	default:
		// La causa real queda en el log del servidor; al cliente solo el
		// problema genérico (sin internals).
		slog.ErrorContext(r.Context(), "error interno", "error", err.Error())
		httpx.WriteProblem(w, r, http.StatusInternalServerError, "error_interno",
			"no fue posible completar la operación")
	}
}

func (h *Handler) listMethods(w http.ResponseWriter, r *http.Request) {
	methods, err := h.service.ListMethods(r.Context())
	if err != nil {
		fail(w, r, err)
		return
	}
	httpx.WriteJSON(w, r, http.StatusOK, map[string]any{"items": methods})
}

func (h *Handler) createMethod(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Code        string `json:"code"`
		Name        string `json:"name"`
		Description string `json:"description"`
	}
	if !decode(w, r, &body) {
		return
	}
	method, err := h.service.CreateMethod(r.Context(), body.Code, body.Name, body.Description)
	if err != nil {
		fail(w, r, err)
		return
	}
	httpx.WriteJSON(w, r, http.StatusCreated, method)
}

func (h *Handler) getMethod(w http.ResponseWriter, r *http.Request) {
	method, err := h.service.GetMethodByCode(r.Context(), chi.URLParam(r, "code"))
	if err != nil {
		fail(w, r, err)
		return
	}
	httpx.WriteJSON(w, r, http.StatusOK, method)
}

func (h *Handler) listVersions(w http.ResponseWriter, r *http.Request) {
	method, err := h.service.GetMethodByCode(r.Context(), chi.URLParam(r, "code"))
	if err != nil {
		fail(w, r, err)
		return
	}
	versions, err := h.service.ListVersions(r.Context(), method.ID)
	if err != nil {
		fail(w, r, err)
		return
	}
	httpx.WriteJSON(w, r, http.StatusOK, map[string]any{"items": versions})
}

func (h *Handler) createVersion(w http.ResponseWriter, r *http.Request) {
	var body struct {
		MethodID string         `json:"method_id"`
		Label    string         `json:"label"`
		Policy   map[string]any `json:"numeric_policy"`
		Notes    string         `json:"notes"`
	}
	if !decode(w, r, &body) {
		return
	}
	version, err := h.service.CreateDraftVersion(r.Context(), body.MethodID, body.Label, body.Policy, body.Notes)
	if err != nil {
		fail(w, r, err)
		return
	}
	httpx.WriteJSON(w, r, http.StatusCreated, version)
}

func (h *Handler) cloneVersion(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Label string `json:"label"`
		Notes string `json:"notes"`
	}
	if !decode(w, r, &body) {
		return
	}
	version, err := h.service.CloneVersion(r.Context(), chi.URLParam(r, "id"), body.Label, body.Notes)
	if err != nil {
		fail(w, r, err)
		return
	}
	httpx.WriteJSON(w, r, http.StatusCreated, version)
}

func (h *Handler) setStatus(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Status     domain.VersionStatus `json:"status"`
		Actor      string               `json:"actor"`
		RowVersion int32                `json:"row_version"`
	}
	if !decode(w, r, &body) {
		return
	}
	version, err := h.service.SetVersionStatus(
		r.Context(), chi.URLParam(r, "id"), body.Status, body.Actor, body.RowVersion,
	)
	if err != nil {
		fail(w, r, err)
		return
	}
	httpx.WriteJSON(w, r, http.StatusOK, version)
}

func (h *Handler) getDefinition(w http.ResponseWriter, r *http.Request) {
	definition, err := h.service.GetDefinition(r.Context(), chi.URLParam(r, "id"))
	if err != nil {
		fail(w, r, err)
		return
	}
	httpx.WriteJSON(w, r, http.StatusOK, definition)
}

func (h *Handler) validate(w http.ResponseWriter, r *http.Request) {
	report, err := h.service.Validate(r.Context(), chi.URLParam(r, "id"))
	if err != nil {
		fail(w, r, err)
		return
	}
	httpx.WriteJSON(w, r, http.StatusOK, report)
}

func (h *Handler) listVariables(w http.ResponseWriter, r *http.Request) {
	variables, err := h.service.ListVariables(r.Context(), chi.URLParam(r, "id"))
	if err != nil {
		fail(w, r, err)
		return
	}
	httpx.WriteJSON(w, r, http.StatusOK, map[string]any{"items": variables})
}

func (h *Handler) upsertVariable(w http.ResponseWriter, r *http.Request) {
	var variable domain.Variable
	if !decode(w, r, &variable) {
		return
	}
	stored, err := h.service.UpsertVariable(r.Context(), chi.URLParam(r, "id"), variable)
	if err != nil {
		fail(w, r, err)
		return
	}
	httpx.WriteJSON(w, r, http.StatusOK, stored)
}

func (h *Handler) deleteVariable(w http.ResponseWriter, r *http.Request) {
	err := h.service.DeleteVariable(r.Context(), chi.URLParam(r, "id"), r.URL.Query().Get("block"), chi.URLParam(r, "key"))
	if err != nil {
		fail(w, r, err)
		return
	}
	httpx.WriteJSON(w, r, http.StatusNoContent, nil)
}

func (h *Handler) impact(w http.ResponseWriter, r *http.Request) {
	impact, err := h.service.Impact(r.Context(), chi.URLParam(r, "id"), r.URL.Query().Get("block"), chi.URLParam(r, "key"))
	if err != nil {
		fail(w, r, err)
		return
	}
	httpx.WriteJSON(w, r, http.StatusOK, impact)
}

func (h *Handler) upsertBlock(w http.ResponseWriter, r *http.Request) {
	var block domain.Block
	if !decode(w, r, &block) {
		return
	}
	stored, err := h.service.UpsertBlock(r.Context(), chi.URLParam(r, "id"), block)
	if err != nil {
		fail(w, r, err)
		return
	}
	httpx.WriteJSON(w, r, http.StatusOK, stored)
}

func (h *Handler) deleteBlock(w http.ResponseWriter, r *http.Request) {
	err := h.service.DeleteBlock(r.Context(), chi.URLParam(r, "id"), chi.URLParam(r, "name"))
	if err != nil {
		fail(w, r, err)
		return
	}
	httpx.WriteJSON(w, r, http.StatusOK, map[string]string{"status": "bloque eliminado"})
}

func (h *Handler) generateCertificatePDF(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Profile string `json:"profile"`
	}
	if !decode(w, r, &body) {
		return
	}
	draft, err := h.service.GenerateCertificatePDF(r.Context(), chi.URLParam(r, "id"), body.Profile)
	if err != nil {
		fail(w, r, err)
		return
	}
	httpx.WriteJSON(w, r, http.StatusCreated, draft)
}

func (h *Handler) downloadCertificatePDF(w http.ResponseWriter, r *http.Request) {
	draft, err := h.service.CertificateDraftPDF(r.Context(), chi.URLParam(r, "id"))
	if err != nil {
		fail(w, r, err)
		return
	}
	if len(draft.PDFContent) == 0 {
		httpx.WriteProblem(w, r, http.StatusNotFound, "sin_contenido",
			"este borrador no tiene PDF persistido (registrado por el flujo antiguo)")
		return
	}
	w.Header().Set("Content-Type", "application/pdf")
	w.Header().Set("Content-Disposition",
		`attachment; filename="borrador-`+draft.RunID[:8]+`-`+draft.Profile+`.pdf"`)
	w.Header().Set("X-Content-Sha256", draft.PDFSHA256)
	w.WriteHeader(http.StatusOK)
	_, _ = w.Write(draft.PDFContent)
}

func (h *Handler) exportRun(w http.ResponseWriter, r *http.Request) {
	export, err := h.service.ExportRun(r.Context(), chi.URLParam(r, "id"))
	if err != nil {
		fail(w, r, err)
		return
	}
	httpx.WriteJSON(w, r, http.StatusOK, export)
}

func (h *Handler) listCertificateProfiles(w http.ResponseWriter, r *http.Request) {
	profiles, err := h.service.ListCertificateProfiles(r.Context(), chi.URLParam(r, "id"))
	if err != nil {
		fail(w, r, err)
		return
	}
	httpx.WriteJSON(w, r, http.StatusOK, map[string]any{"items": profiles})
}

func (h *Handler) upsertCertificateProfile(w http.ResponseWriter, r *http.Request) {
	var profile domain.CertificateProfile
	if !decode(w, r, &profile) {
		return
	}
	stored, err := h.service.UpsertCertificateProfile(r.Context(), chi.URLParam(r, "id"), profile)
	if err != nil {
		fail(w, r, err)
		return
	}
	httpx.WriteJSON(w, r, http.StatusOK, stored)
}

func (h *Handler) previewFormula(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Formula   string                        `json:"formula"`
		BaseRunID string                        `json:"base_run_id"`
		Inputs    map[string]domain.EngineValue `json:"inputs"`
	}
	if !decode(w, r, &body) {
		return
	}
	preview, err := h.service.PreviewFormula(
		r.Context(), chi.URLParam(r, "id"), body.Formula, body.BaseRunID, body.Inputs)
	if err != nil {
		fail(w, r, err)
		return
	}
	httpx.WriteJSON(w, r, http.StatusOK, preview)
}

// createCalculablePattern da de alta una masa patrón calculable: valores
// derivados por extracción + ficha de catálogo, en una sola operación.
func (h *Handler) createCalculablePattern(w http.ResponseWriter, r *http.Request) {
	var input domain.CalculablePatternInput
	if !decode(w, r, &input) {
		return
	}
	derived, err := h.service.RegisterCalculablePattern(r.Context(), chi.URLParam(r, "id"), input)
	if err != nil {
		fail(w, r, err)
		return
	}
	httpx.WriteJSON(w, r, http.StatusCreated, map[string]any{
		"code":    input.Code,
		"derived": derived,
	})
}

// createAmbientPattern da de alta un equipo ambiental calculable.
func (h *Handler) createAmbientPattern(w http.ResponseWriter, r *http.Request) {
	var input domain.AmbientPatternInput
	if !decode(w, r, &input) {
		return
	}
	if err := h.service.RegisterAmbientPattern(r.Context(), chi.URLParam(r, "id"), input); err != nil {
		fail(w, r, err)
		return
	}
	httpx.WriteJSON(w, r, http.StatusCreated, map[string]any{"code": input.Code})
}

func (h *Handler) upsertTable(w http.ResponseWriter, r *http.Request) {
	var table domain.ReferenceTable
	if !decode(w, r, &table) {
		return
	}
	stored, err := h.service.UpsertReferenceTable(r.Context(), chi.URLParam(r, "id"), table)
	if err != nil {
		fail(w, r, err)
		return
	}
	httpx.WriteJSON(w, r, http.StatusOK, stored)
}

func (h *Handler) upsertSection(w http.ResponseWriter, r *http.Request) {
	var section domain.FormSection
	if !decode(w, r, &section) {
		return
	}
	stored, err := h.service.UpsertSection(r.Context(), chi.URLParam(r, "id"), section)
	if err != nil {
		fail(w, r, err)
		return
	}
	httpx.WriteJSON(w, r, http.StatusOK, stored)
}

func (h *Handler) listSessions(w http.ResponseWriter, r *http.Request) {
	limit, _ := strconv.Atoi(r.URL.Query().Get("limit"))
	sessions, err := h.service.ListSessions(r.Context(), int32(limit), 0)
	if err != nil {
		fail(w, r, err)
		return
	}
	httpx.WriteJSON(w, r, http.StatusOK, map[string]any{"items": sessions})
}

func (h *Handler) createSession(w http.ResponseWriter, r *http.Request) {
	var session domain.Session
	if !decode(w, r, &session) {
		return
	}
	created, err := h.service.CreateSession(r.Context(), session)
	if err != nil {
		fail(w, r, err)
		return
	}
	httpx.WriteJSON(w, r, http.StatusCreated, created)
}

func (h *Handler) getSession(w http.ResponseWriter, r *http.Request) {
	session, err := h.service.GetSession(r.Context(), chi.URLParam(r, "id"))
	if err != nil {
		fail(w, r, err)
		return
	}
	httpx.WriteJSON(w, r, http.StatusOK, session)
}

func (h *Handler) saveInputs(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Inputs map[string]domain.EngineValue `json:"inputs"`
	}
	if !decode(w, r, &body) {
		return
	}
	session, err := h.service.SaveInputs(r.Context(), chi.URLParam(r, "id"), body.Inputs)
	if err != nil {
		fail(w, r, err)
		return
	}
	httpx.WriteJSON(w, r, http.StatusOK, session)
}

func (h *Handler) executeSession(w http.ResponseWriter, r *http.Request) {
	run, err := h.service.Execute(r.Context(), app.ExecuteOptions{
		SessionID:     chi.URLParam(r, "id"),
		CorrelationID: httpx.CorrelationID(r.Context()),
	})
	if err != nil {
		fail(w, r, err)
		return
	}
	httpx.WriteJSON(w, r, http.StatusCreated, run)
}

func (h *Handler) executeLaboratory(w http.ResponseWriter, r *http.Request) {
	var body struct {
		VersionID string                        `json:"version_id"`
		SessionID string                        `json:"session_id"`
		Inputs    map[string]domain.EngineValue `json:"inputs"`
	}
	if !decode(w, r, &body) {
		return
	}
	run, err := h.service.Execute(r.Context(), app.ExecuteOptions{
		VersionID:     body.VersionID,
		SessionID:     body.SessionID,
		Inputs:        body.Inputs,
		CorrelationID: httpx.CorrelationID(r.Context()),
	})
	if err != nil {
		fail(w, r, err)
		return
	}
	httpx.WriteJSON(w, r, http.StatusCreated, run)
}

func (h *Handler) getRun(w http.ResponseWriter, r *http.Request) {
	run, err := h.service.GetRun(r.Context(), chi.URLParam(r, "id"))
	if err != nil {
		fail(w, r, err)
		return
	}
	httpx.WriteJSON(w, r, http.StatusOK, run)
}

func (h *Handler) listRuns(w http.ResponseWriter, r *http.Request) {
	limit, _ := strconv.Atoi(r.URL.Query().Get("limit"))
	runs, err := h.service.ListRuns(r.Context(), chi.URLParam(r, "id"), int32(limit))
	if err != nil {
		fail(w, r, err)
		return
	}
	httpx.WriteJSON(w, r, http.StatusOK, map[string]any{"items": runs})
}

func (h *Handler) compare(w http.ResponseWriter, r *http.Request) {
	before := r.URL.Query().Get("before")
	after := r.URL.Query().Get("after")
	if before == "" || after == "" {
		httpx.WriteProblem(w, r, http.StatusBadRequest, "solicitud_invalida",
			"hacen falta los parámetros `before` y `after`")
		return
	}
	differences, err := h.service.Compare(r.Context(), before, after)
	if err != nil {
		fail(w, r, err)
		return
	}
	httpx.WriteJSON(w, r, http.StatusOK, map[string]any{
		"before": before, "after": after, "differences": differences,
	})
}

// certificateHTML devuelve el documento preliminar en HTML.
//
// Es la entrada de la generación de PDF con Chromium.
func (h *Handler) certificateHTML(w http.ResponseWriter, r *http.Request) {
	document, err := h.service.CertificateHTML(r.Context(), chi.URLParam(r, "id"), r.URL.Query().Get("profile"))
	if err != nil {
		fail(w, r, err)
		return
	}
	w.Header().Set("Content-Type", "text/html; charset=utf-8")
	// El documento es un borrador: no debe quedar en ninguna caché.
	w.Header().Set("Cache-Control", "no-store")
	w.WriteHeader(http.StatusOK)
	if _, err := w.Write([]byte(document)); err != nil {
		return
	}
}

func (h *Handler) registerDraft(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Profile    string `json:"profile"`
		SHA256     string `json:"pdf_sha256"`
		Bytes      int32  `json:"pdf_bytes"`
		StorageKey string `json:"storage_key"`
	}
	if !decode(w, r, &body) {
		return
	}
	draft, err := h.service.RegisterCertificateDraft(
		r.Context(), chi.URLParam(r, "id"), body.Profile, body.SHA256, body.Bytes, body.StorageKey,
	)
	if err != nil {
		fail(w, r, err)
		return
	}
	httpx.WriteJSON(w, r, http.StatusCreated, draft)
}

func (h *Handler) listDrafts(w http.ResponseWriter, r *http.Request) {
	drafts, err := h.service.ListCertificateDrafts(r.Context(), chi.URLParam(r, "id"))
	if err != nil {
		fail(w, r, err)
		return
	}
	httpx.WriteJSON(w, r, http.StatusOK, map[string]any{"items": drafts})
}

// functionCatalog devuelve el catálogo del motor para el editor de fórmulas.
func (h *Handler) functionCatalog(w http.ResponseWriter, r *http.Request) {
	catalog, err := h.service.FunctionCatalog(r.Context())
	if err != nil {
		fail(w, r, err)
		return
	}
	httpx.WriteJSON(w, r, http.StatusOK, map[string]any{"items": catalog})
}
