package domain

import (
	"context"
	"time"
)

// Session es una sesión de captura de calibración.
type Session struct {
	ID             string `json:"id"`
	VersionID      string `json:"version_id"`
	Reference      string `json:"reference"`
	InstrumentCode string `json:"instrument_code"`
	Technician     string `json:"technician"`
	// Datos administrativos del certificado: capturados, nunca inventados.
	ClientName        string                 `json:"client_name"`
	ClientAddress     string                 `json:"client_address"`
	CertificateNumber string                 `json:"certificate_number"`
	Details           map[string]string      `json:"details"`
	Status            string                 `json:"status"`
	// Revisión del metrólogo: identidad de la sesión autenticada, sellada
	// una sola vez. El certificado sigue siendo borrador.
	ReviewedBy string     `json:"reviewed_by,omitempty"`
	ReviewedAt *time.Time `json:"reviewed_at,omitempty"`
	Inputs            map[string]EngineValue `json:"inputs"`
	CreatedAt         time.Time              `json:"created_at"`
	UpdatedAt         time.Time              `json:"updated_at"`
}

// RunKind distingue una calibración de una prueba de laboratorio.
type RunKind string

// Tipos de ejecución.
const (
	// RunCalibration pertenece a una sesión real de calibración.
	RunCalibration RunKind = "calibration"
	// RunLaboratory es una prueba del metrólogo: no genera certificado.
	RunLaboratory RunKind = "laboratory"
)

// Run es una ejecución de cálculo ya persistida. Es inmutable.
type Run struct {
	ID               string                 `json:"id"`
	SessionID        string                 `json:"session_id,omitempty"`
	VersionID        string                 `json:"version_id"`
	Kind             RunKind                `json:"kind"`
	Status           string                 `json:"status"`
	EngineVersion    string                 `json:"engine_version"`
	CoreVersion      string                 `json:"core_version"`
	FunctionsVersion string                 `json:"functions_version"`
	Inputs           map[string]EngineValue `json:"inputs"`
	Results          map[string]EngineValue `json:"results"`
	Intermediate     map[string]EngineValue `json:"intermediate"`
	Warnings         []map[string]any       `json:"warnings"`
	Provisional      []string               `json:"provisional"`
	Trace            map[string]any         `json:"trace"`
	ErrorDetail      map[string]any         `json:"error_detail,omitempty"`
	DurationMS       int32                  `json:"duration_ms"`
	CreatedAt        time.Time              `json:"created_at"`
}

// IsProvisional indica si algún resultado depende de una regla sin aprobar.
func (r Run) IsProvisional() bool { return len(r.Provisional) > 0 }

// CertificateDraft es un borrador de certificado. Nunca es oficial.
type CertificateDraft struct {
	ID         string    `json:"id"`
	RunID      string    `json:"run_id"`
	Profile    string    `json:"profile"`
	Official   bool      `json:"official"`
	PDFSHA256  string    `json:"pdf_sha256,omitempty"`
	PDFBytes   int32     `json:"pdf_bytes"`
	StorageKey string    `json:"storage_key,omitempty"`
	CreatedAt  time.Time `json:"created_at"`
	// PDFContent viaja solo al crear o descargar; nunca en listados.
	PDFContent []byte `json:"-"`
}

// SessionRepository es el puerto de persistencia de sesiones y ejecuciones.
type SessionRepository interface {
	CreateSession(ctx context.Context, session Session) (Session, error)
	GetSession(ctx context.Context, id string) (Session, error)
	ListSessions(ctx context.Context, limit, offset int32) ([]Session, error)
	SaveInputs(ctx context.Context, id string, inputs map[string]EngineValue, status string) (Session, error)
	ReviewSession(ctx context.Context, id, reviewedBy, certificateNumber string) (Session, error)
	NextCertificateIndex(ctx context.Context, prefix string, year int32) (int32, error)

	CreateRun(ctx context.Context, run Run) (Run, error)
	GetRun(ctx context.Context, id string) (Run, error)
	ListRunsBySession(ctx context.Context, sessionID string) ([]Run, error)
	ListRunsByVersion(ctx context.Context, versionID string, limit int32) ([]Run, error)

	CreateCertificateDraft(ctx context.Context, draft CertificateDraft) (CertificateDraft, error)
	GetCertificateDraft(ctx context.Context, id string) (CertificateDraft, error)
	GetCertificateDraftContent(ctx context.Context, id string) (CertificateDraft, error)
	ListCertificateDrafts(ctx context.Context, runID string) ([]CertificateDraft, error)
}
