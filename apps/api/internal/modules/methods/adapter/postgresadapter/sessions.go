package postgresadapter

import (
	"context"
	"encoding/json"
	"fmt"

	"github.com/jackc/pgx/v5/pgtype"

	"github.com/metrocal/platform/apps/api/internal/modules/methods/domain"
	"github.com/metrocal/platform/apps/api/internal/platform/postgres/db"
)

// encode serializa a JSON, devolviendo `{}` ante un valor nulo.
func encode(value any, fallback string) ([]byte, error) {
	if value == nil {
		return []byte(fallback), nil
	}
	raw, err := json.Marshal(value)
	if err != nil {
		return nil, fmt.Errorf("no fue posible serializar: %w", err)
	}
	return raw, nil
}

func toSession(row db.MetrocalCalibrationSession) domain.Session {
	session := domain.Session{
		ID:                uuidString(row.ID),
		VersionID:         uuidString(row.VersionID),
		Reference:         row.Reference,
		InstrumentCode:    row.InstrumentCode,
		Technician:        row.Technician,
		Status:            row.Status,
		Inputs:            map[string]domain.EngineValue{},
		ClientName:        row.ClientName,
		ClientAddress:     row.ClientAddress,
		CertificateNumber: row.CertificateNumber,
		Details:           map[string]string{},
		ReviewedBy:        row.ReviewedBy,
		ReviewedAt:        optionalTimestamp(row.ReviewedAt),
		CreatedAt:         timestamp(row.CreatedAt),
		UpdatedAt:         timestamp(row.UpdatedAt),
	}
	_ = json.Unmarshal(row.Inputs, &session.Inputs)
	_ = json.Unmarshal(row.Details, &session.Details)
	return session
}

// ReviewSession marca la sesión revisada y asigna número si no traía.
func (r *Repository) ReviewSession(
	ctx context.Context, id, reviewedBy, certificateNumber string,
) (domain.Session, error) {
	parsed, err := uuid(id)
	if err != nil {
		return domain.Session{}, err
	}
	row, err := r.q(ctx).ReviewSession(ctx, db.ReviewSessionParams{
		ID:                parsed,
		ReviewedBy:        reviewedBy,
		CertificateNumber: certificateNumber,
	})
	if err != nil {
		return domain.Session{}, translate(err)
	}
	return toSession(row), nil
}

// NextCertificateIndex incrementa el correlativo anual del prefijo, en la
// transacción del contexto: sin duplicados bajo concurrencia.
func (r *Repository) NextCertificateIndex(
	ctx context.Context, prefix string, year int32,
) (int32, error) {
	index, err := r.q(ctx).NextCertificateIndex(ctx, db.NextCertificateIndexParams{
		Prefix: prefix,
		Year:   year,
	})
	if err != nil {
		return 0, translate(err)
	}
	return index, nil
}

func toRun(row db.MetrocalCalculationRun) domain.Run {
	run := domain.Run{
		ID:               uuidString(row.ID),
		SessionID:        uuidString(row.SessionID),
		VersionID:        uuidString(row.VersionID),
		Kind:             domain.RunKind(row.Kind),
		Status:           row.Status,
		EngineVersion:    row.EngineVersion,
		CoreVersion:      row.CoreVersion,
		FunctionsVersion: row.FunctionsVersion,
		DurationMS:       row.DurationMs,
		CreatedAt:        timestamp(row.CreatedAt),
	}
	_ = json.Unmarshal(row.Inputs, &run.Inputs)
	_ = json.Unmarshal(row.Results, &run.Results)
	_ = json.Unmarshal(row.Intermediate, &run.Intermediate)
	_ = json.Unmarshal(row.Warnings, &run.Warnings)
	_ = json.Unmarshal(row.Provisional, &run.Provisional)
	_ = json.Unmarshal(row.Trace, &run.Trace)
	if len(row.ErrorDetail) > 0 {
		_ = json.Unmarshal(row.ErrorDetail, &run.ErrorDetail)
	}
	return run
}

// CreateSession registra una sesión de captura.
func (r *Repository) CreateSession(ctx context.Context, session domain.Session) (domain.Session, error) {
	versionID, err := uuid(session.VersionID)
	if err != nil {
		return domain.Session{}, err
	}
	inputs, err := encode(session.Inputs, "{}")
	if err != nil {
		return domain.Session{}, err
	}
	details, err := encode(session.Details, "{}")
	if err != nil {
		return domain.Session{}, err
	}
	row, err := r.q(ctx).CreateSession(ctx, db.CreateSessionParams{
		VersionID:         versionID,
		Reference:         session.Reference,
		InstrumentCode:    session.InstrumentCode,
		Technician:        session.Technician,
		Inputs:            inputs,
		ClientName:        session.ClientName,
		ClientAddress:     session.ClientAddress,
		CertificateNumber: session.CertificateNumber,
		Details:           details,
	})
	if err != nil {
		return domain.Session{}, translate(err)
	}
	return toSession(row), nil
}

// GetSession devuelve una sesión por identificador.
func (r *Repository) GetSession(ctx context.Context, id string) (domain.Session, error) {
	parsed, err := uuid(id)
	if err != nil {
		return domain.Session{}, err
	}
	row, err := r.q(ctx).GetSession(ctx, parsed)
	if err != nil {
		return domain.Session{}, translate(err)
	}
	return toSession(row), nil
}

// ListSessions devuelve las sesiones más recientes.
func (r *Repository) ListSessions(ctx context.Context, limit, offset int32) ([]domain.Session, error) {
	rows, err := r.q(ctx).ListSessions(ctx, db.ListSessionsParams{PageSize: limit, PageOffset: offset})
	if err != nil {
		return nil, translate(err)
	}
	sessions := make([]domain.Session, 0, len(rows))
	for _, row := range rows {
		sessions = append(sessions, toSession(row))
	}
	return sessions, nil
}

// SaveInputs guarda las mediciones capturadas.
func (r *Repository) SaveInputs(
	ctx context.Context, id string, inputs map[string]domain.EngineValue, status string,
) (domain.Session, error) {
	parsed, err := uuid(id)
	if err != nil {
		return domain.Session{}, err
	}
	encoded, err := encode(inputs, "{}")
	if err != nil {
		return domain.Session{}, err
	}
	row, err := r.q(ctx).UpdateSessionInputs(ctx, db.UpdateSessionInputsParams{
		ID: parsed, Inputs: encoded, Status: status,
	})
	if err != nil {
		return domain.Session{}, translate(err)
	}
	return toSession(row), nil
}

// CreateRun persiste una ejecución. La tabla es inmutable por disparador.
func (r *Repository) CreateRun(ctx context.Context, run domain.Run) (domain.Run, error) {
	versionID, err := uuid(run.VersionID)
	if err != nil {
		return domain.Run{}, err
	}
	params := db.CreateRunParams{
		VersionID:        versionID,
		Kind:             string(run.Kind),
		Status:           run.Status,
		EngineVersion:    run.EngineVersion,
		CoreVersion:      run.CoreVersion,
		FunctionsVersion: run.FunctionsVersion,
		DurationMs:       run.DurationMS,
	}
	if run.SessionID != "" {
		sessionID, err := uuid(run.SessionID)
		if err != nil {
			return domain.Run{}, err
		}
		params.SessionID = sessionID
	}
	for target, value := range map[*[]byte]any{
		&params.Inputs:       run.Inputs,
		&params.Results:      run.Results,
		&params.Intermediate: run.Intermediate,
	} {
		encoded, err := encode(value, "{}")
		if err != nil {
			return domain.Run{}, err
		}
		*target = encoded
	}
	for target, value := range map[*[]byte]any{
		&params.Warnings:    run.Warnings,
		&params.Provisional: run.Provisional,
	} {
		encoded, err := encode(value, "[]")
		if err != nil {
			return domain.Run{}, err
		}
		*target = encoded
	}
	trace, err := encode(run.Trace, "{}")
	if err != nil {
		return domain.Run{}, err
	}
	params.Trace = trace
	if run.ErrorDetail != nil {
		detail, err := encode(run.ErrorDetail, "{}")
		if err != nil {
			return domain.Run{}, err
		}
		params.ErrorDetail = detail
	}

	row, err := r.q(ctx).CreateRun(ctx, params)
	if err != nil {
		return domain.Run{}, translate(err)
	}
	return toRun(row), nil
}

// GetRun devuelve una ejecución por identificador.
func (r *Repository) GetRun(ctx context.Context, id string) (domain.Run, error) {
	parsed, err := uuid(id)
	if err != nil {
		return domain.Run{}, err
	}
	row, err := r.q(ctx).GetRun(ctx, parsed)
	if err != nil {
		return domain.Run{}, translate(err)
	}
	return toRun(row), nil
}

// ListRunsBySession devuelve el historial de una sesión.
func (r *Repository) ListRunsBySession(ctx context.Context, sessionID string) ([]domain.Run, error) {
	parsed, err := uuid(sessionID)
	if err != nil {
		return nil, err
	}
	rows, err := r.q(ctx).ListRunsBySession(ctx, parsed)
	if err != nil {
		return nil, translate(err)
	}
	runs := make([]domain.Run, 0, len(rows))
	for _, row := range rows {
		runs = append(runs, toRun(row))
	}
	return runs, nil
}

// ListRunsByVersion devuelve las ejecuciones de una versión del método.
func (r *Repository) ListRunsByVersion(ctx context.Context, versionID string, limit int32) ([]domain.Run, error) {
	parsed, err := uuid(versionID)
	if err != nil {
		return nil, err
	}
	rows, err := r.q(ctx).ListRunsByVersion(ctx, db.ListRunsByVersionParams{
		VersionID: parsed, PageSize: limit,
	})
	if err != nil {
		return nil, translate(err)
	}
	runs := make([]domain.Run, 0, len(rows))
	for _, row := range rows {
		runs = append(runs, toRun(row))
	}
	return runs, nil
}

func toDraft(row db.MetrocalCertificateDraft) domain.CertificateDraft {
	return domain.CertificateDraft{
		ID:         uuidString(row.ID),
		RunID:      uuidString(row.RunID),
		Profile:    row.Profile,
		Official:   row.Official,
		PDFSHA256:  text(row.PdfSha256),
		PDFBytes:   row.PdfBytes,
		StorageKey: text(row.StorageKey),
		CreatedAt:  timestamp(row.CreatedAt),
	}
}

// CreateCertificateDraft registra un borrador de certificado.
func (r *Repository) CreateCertificateDraft(
	ctx context.Context, draft domain.CertificateDraft,
) (domain.CertificateDraft, error) {
	runID, err := uuid(draft.RunID)
	if err != nil {
		return domain.CertificateDraft{}, err
	}
	row, err := r.q(ctx).CreateCertificateDraft(ctx, db.CreateCertificateDraftParams{
		RunID:      runID,
		Profile:    draft.Profile,
		PdfSha256:  optional(draft.PDFSHA256),
		PdfBytes:   draft.PDFBytes,
		StorageKey: optional(draft.StorageKey),
		PdfContent: draft.PDFContent,
	})
	if err != nil {
		return domain.CertificateDraft{}, translate(err)
	}
	return toDraft(row), nil
}

// GetCertificateDraft devuelve un borrador por identificador.
func (r *Repository) GetCertificateDraft(ctx context.Context, id string) (domain.CertificateDraft, error) {
	parsed, err := uuid(id)
	if err != nil {
		return domain.CertificateDraft{}, err
	}
	row, err := r.q(ctx).GetCertificateDraft(ctx, parsed)
	if err != nil {
		return domain.CertificateDraft{}, translate(err)
	}
	return toDraft(row), nil
}

// GetCertificateDraftContent devuelve un borrador CON su PDF.
func (r *Repository) GetCertificateDraftContent(
	ctx context.Context, id string,
) (domain.CertificateDraft, error) {
	parsed, err := uuid(id)
	if err != nil {
		return domain.CertificateDraft{}, err
	}
	row, err := r.q(ctx).GetCertificateDraftContent(ctx, parsed)
	if err != nil {
		return domain.CertificateDraft{}, translate(err)
	}
	draft := domain.CertificateDraft{
		ID:         uuidString(row.ID),
		RunID:      uuidString(row.RunID),
		Profile:    row.Profile,
		PDFBytes:   row.PdfBytes,
		PDFContent: row.PdfContent,
	}
	if row.PdfSha256 != nil {
		draft.PDFSHA256 = *row.PdfSha256
	}
	return draft, nil
}

// ListCertificateDrafts devuelve los borradores de una ejecución.
func (r *Repository) ListCertificateDrafts(ctx context.Context, runID string) ([]domain.CertificateDraft, error) {
	parsed, err := uuid(runID)
	if err != nil {
		return nil, err
	}
	rows, err := r.q(ctx).ListCertificateDraftsByRun(ctx, parsed)
	if err != nil {
		return nil, translate(err)
	}
	drafts := make([]domain.CertificateDraft, 0, len(rows))
	for _, row := range rows {
		drafts = append(drafts, toDraft(row))
	}
	return drafts, nil
}

var (
	_ domain.Repository        = (*Repository)(nil)
	_ domain.SessionRepository = (*Repository)(nil)
)

// unusedPGType mantiene la importación de pgtype documentada en un solo sitio.
var _ = pgtype.UUID{}
