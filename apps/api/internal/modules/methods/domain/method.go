// Package domain contiene el modelo de los métodos de calibración.
//
// Un método es una configuración versionada, no código. El dominio no conoce
// HTTP, PostgreSQL ni el motor de cálculo: solo declara los puertos que los
// adaptadores deben implementar.
package domain

import (
	"context"
	"errors"
	"regexp"
	"time"
)

// Errores del dominio.
var (
	// ErrNotFound indica que el recurso no existe o no es visible.
	ErrNotFound = errors.New("no encontrado")
	// ErrVersionApproved indica un intento de modificar una versión aprobada.
	ErrVersionApproved = errors.New("la versión está aprobada y es inmutable")
	// ErrInvalidKey indica un identificador de variable no admisible.
	ErrInvalidKey = errors.New("identificador de variable no admisible")
	// ErrVariableInUse indica que otras fórmulas dependen de la variable.
	ErrVariableInUse = errors.New("la variable es usada por otras fórmulas")
	// ErrConflict indica un choque de concurrencia optimista.
	ErrConflict = errors.New("la versión fue modificada por otro usuario")
	// ErrTemplateConflict señala nombres ya ocupados al aplicar una plantilla.
	ErrTemplateConflict = errors.New("la plantilla choca con nombres existentes en la versión")
)

// VersionStatus es el estado del ciclo de vida de una versión.
type VersionStatus string

// Estados del ciclo de vida.
const (
	StatusDraft        VersionStatus = "draft"
	StatusInValidation VersionStatus = "in_validation"
	StatusInReview     VersionStatus = "in_review"
	StatusApproved     VersionStatus = "approved"
	StatusCurrent      VersionStatus = "current"
	StatusRetired      VersionStatus = "retired"
)

// IsEditable indica si la versión admite cambios de contenido.
func (s VersionStatus) IsEditable() bool {
	return s == StatusDraft || s == StatusInValidation
}

// VariableRole es el papel de una variable dentro del método.
type VariableRole string

// Papeles posibles.
const (
	RoleInput        VariableRole = "input"
	RoleConstant     VariableRole = "constant"
	RoleIntermediate VariableRole = "intermediate"
	RoleResult       VariableRole = "result"
)

// IsDerived indica si el valor proviene de una fórmula.
func (r VariableRole) IsDerived() bool {
	return r == RoleIntermediate || r == RoleResult
}

// DataType es el tipo declarado de una variable.
type DataType string

// Tipos admitidos.
const (
	TypeNumber      DataType = "number"
	TypeText        DataType = "text"
	TypeBoolean     DataType = "boolean"
	TypeNumberArray DataType = "number_array"
)

// Method es un método de calibración.
type Method struct {
	ID          string    `json:"id"`
	Code        string    `json:"code"`
	Name        string    `json:"name"`
	Description string    `json:"description"`
	CreatedAt   time.Time `json:"created_at"`
	UpdatedAt   time.Time `json:"updated_at"`
}

// Version es una versión concreta de un método.
type Version struct {
	ID            string         `json:"id"`
	MethodID      string         `json:"method_id"`
	Label         string         `json:"label"`
	Status        VersionStatus  `json:"status"`
	NumericPolicy map[string]any `json:"numeric_policy"`
	Notes         string         `json:"notes"`
	RowVersion    int32          `json:"row_version"`
	ApprovedBy    *string        `json:"approved_by,omitempty"`
	ApprovedAt    *time.Time     `json:"approved_at,omitempty"`
	CreatedAt     time.Time      `json:"created_at"`
	UpdatedAt     time.Time      `json:"updated_at"`
}

// Provenance es la procedencia documental de una variable.
//
// Es evidencia de origen, nunca un mecanismo de resolución: el motor rechaza
// identificadores con forma de celda.
type Provenance struct {
	Sheet string `json:"sheet,omitempty"`
	Cell  string `json:"cell,omitempty"`
	Note  string `json:"note,omitempty"`
}

// Variable es una variable declarada en una versión del método.
type Variable struct {
	Key             string       `json:"key"`
	TechnicalID     string       `json:"technical_id,omitempty"`
	Role            VariableRole `json:"role"`
	DataType        DataType     `json:"data_type"`
	Unit            string       `json:"unit,omitempty"`
	Formula         string       `json:"formula,omitempty"`
	ConstantValue   any          `json:"constant_value,omitempty"`
	Required        bool         `json:"required"`
	PendingApproval bool         `json:"pending_approval"`
	Description     string       `json:"description,omitempty"`
	Provenance      *Provenance  `json:"provenance,omitempty"`
	DisplayOrder    int32        `json:"display_order"`
	// BlockName indica el bloque al que pertenece la variable. Vacío para
	// las variables escalares.
	BlockName string `json:"block_name,omitempty"`
}

// Block es un bloque repetible: una colección de filas sobre la que se
// ejecutan las mismas fórmulas. Sus columnas son las variables cuyo
// `BlockName` coincide con este bloque.
type Block struct {
	Name         string `json:"name"`
	MinRows      int32  `json:"min_rows"`
	MaxRows      *int32 `json:"max_rows,omitempty"`
	Description  string `json:"description,omitempty"`
	DisplayOrder int32  `json:"display_order"`
}

// ReferenceTable es una tabla de referencia versionada.
type ReferenceTable struct {
	Name         string           `json:"name"`
	TableVersion string           `json:"table_version"`
	Columns      []map[string]any `json:"columns"`
	Rows         [][]any          `json:"rows"`
	Provenance   string           `json:"provenance,omitempty"`
}

// FormField es un campo de captura vinculado a una variable.
type FormField struct {
	ID           string         `json:"id"`
	SectionID    string         `json:"section_id"`
	VariableKey  string         `json:"variable_key"`
	Label        string         `json:"label"`
	HelpText     string         `json:"help_text,omitempty"`
	Control      string         `json:"control"`
	Unit         string         `json:"unit,omitempty"`
	Required     bool           `json:"required"`
	DisplayOrder int32          `json:"display_order"`
	Config       map[string]any `json:"config"`
}

// FormSection agrupa campos de captura.
type FormSection struct {
	ID           string      `json:"id"`
	Key          string      `json:"key"`
	Title        string      `json:"title"`
	Description  string      `json:"description,omitempty"`
	Repeatable   bool        `json:"repeatable"`
	MinRows      int32       `json:"min_rows"`
	MaxRows      int32       `json:"max_rows"`
	DisplayOrder int32       `json:"display_order"`
	Fields       []FormField `json:"fields"`
}

// Definition reúne todo lo que el motor necesita para ejecutar una versión.
type Definition struct {
	Method              Method               `json:"method"`
	Version             Version              `json:"version"`
	Variables           []Variable           `json:"variables"`
	ReferenceTables     []ReferenceTable     `json:"reference_tables"`
	Blocks              []Block              `json:"blocks"`
	Sections            []FormSection        `json:"sections"`
	CertificateProfiles []CertificateProfile `json:"certificate_profiles"`
}

// variableKeyPattern replica la restricción del motor y de la base.
var variableKeyPattern = regexp.MustCompile(`^[A-Za-z_][A-Za-z0-9_]{0,63}$`)

// spreadsheetCellPattern detecta identificadores con forma de celda.
var spreadsheetCellPattern = regexp.MustCompile(`^[A-Za-z]{1,3}[0-9]{1,7}$`)

// ValidateVariableKey comprueba que el identificador sea admisible.
//
// Rechaza las referencias de hoja de cálculo: una celda no es un concepto
// metrológico y su posición no debe gobernar un cálculo.
func ValidateVariableKey(key string) error {
	if !variableKeyPattern.MatchString(key) {
		return ErrInvalidKey
	}
	if spreadsheetCellPattern.MatchString(key) {
		return ErrInvalidKey
	}
	return nil
}

// Repository es el puerto de persistencia que necesita la capa de aplicación.
type Repository interface {
	ListMethods(ctx context.Context) ([]Method, error)
	GetMethodByCode(ctx context.Context, code string) (Method, error)
	CreateMethod(ctx context.Context, code, name, description string) (Method, error)

	ListVersions(ctx context.Context, methodID string) ([]Version, error)
	GetVersion(ctx context.Context, versionID string) (Version, error)
	CreateVersion(ctx context.Context, methodID, label string, policy map[string]any, notes string) (Version, error)
	SetVersionStatus(ctx context.Context, versionID string, status VersionStatus, actor string, expectedRowVersion int32) (Version, error)

	ListVariables(ctx context.Context, versionID string) ([]Variable, error)
	UpsertVariable(ctx context.Context, versionID string, variable Variable) (Variable, error)
	DeleteVariable(ctx context.Context, versionID, blockName, key string) error
	DeleteBlock(ctx context.Context, versionID, name string) error
	UpsertCertificateProfile(ctx context.Context, versionID string, profile CertificateProfile) (CertificateProfile, error)
	ListCertificateProfiles(ctx context.Context, versionID string) ([]CertificateProfile, error)
	GetCertificateProfile(ctx context.Context, versionID, name string) (CertificateProfile, error)

	ListReferenceTables(ctx context.Context, versionID string) ([]ReferenceTable, error)
	UpsertReferenceTable(ctx context.Context, versionID string, table ReferenceTable) (ReferenceTable, error)

	ListBlocks(ctx context.Context, versionID string) ([]Block, error)
	UpsertBlock(ctx context.Context, versionID string, block Block) (Block, error)

	ListSections(ctx context.Context, versionID string) ([]FormSection, error)
	UpsertSection(ctx context.Context, versionID string, section FormSection) (FormSection, error)
}

// CertificateBlock es un bloque de presentacion de un perfil de certificado.
//
// `type` decide como se interpreta: header, lab_info, instrument, text,
// variables (lista etiqueta-variable), results_table (todas las variables de
// resultado), points_table (tabla por punto del metodo), note y footer.
type CertificateBlock struct {
	Type  string `json:"type"`
	Title string `json:"title,omitempty"`
	Text  string `json:"text,omitempty"`
	// Variables a imprimir: etiqueta, clave y formato numerico.
	Fields []CertificateField `json:"fields,omitempty"`
	// Visibilidad condicional: la variable debe valer `equals`.
	VisibleIfVariable string `json:"visible_if_variable,omitempty"`
	VisibleIfEquals   string `json:"visible_if_equals,omitempty"`
	// points_table: "secundaria" imprime la segunda tabla (filas 36-46 del
	// original, conversion lb/kg); vacio o "primaria", la principal.
	Rows string `json:"rows,omitempty"`
	// Decimales dinamicos de la tabla por punto: base "decim" (la regla de
	// kU(E)!G4: decimales de la resolucion d) mas los desplazamientos
	// documentados por perfil. Solo presentacion; el valor no se altera.
	DecimalsBase              string `json:"decimals_base,omitempty"`
	ValueDecimalsOffset       *int32 `json:"value_decimals_offset,omitempty"`
	UncertaintyDecimalsOffset *int32 `json:"uncertainty_decimals_offset,omitempty"`
}

// CertificateField vincula una variable del motor a una celda del documento.
type CertificateField struct {
	Label    string `json:"label"`
	Variable string `json:"variable"`
	// Decimales de presentacion; nil conserva el valor sin redondear. El
	// redondeo es SOLO de presentacion: el valor persistido no se toca.
	Decimals *int32 `json:"decimals,omitempty"`
	// Decimales dinamicos: "decim" mas el desplazamiento. Si esta presente,
	// prevalece sobre `Decimals`.
	DecimalsFrom   string `json:"decimals_from,omitempty"`
	DecimalsOffset int32  `json:"decimals_offset,omitempty"`
	Unit           string `json:"unit,omitempty"`
}

// CertificateProfile es la configuracion versionada de un certificado.
type CertificateProfile struct {
	ID        string             `json:"id,omitempty"`
	VersionID string             `json:"version_id,omitempty"`
	Name      string             `json:"name"`
	Title     string             `json:"title,omitempty"`
	Blocks    []CertificateBlock `json:"blocks"`
}

// AuditEntry es una accion auditable sobre la configuracion o los datos.
type AuditEntry struct {
	// Action en forma `recurso.verbo`, por ejemplo `variable.update`.
	Action       string
	ResourceType string
	ResourceID   string
	// Payload estructurado: version anterior, nueva y cambios. Sin secretos.
	Payload map[string]any
}

// Auditor registra acciones en la bitacora append-only. La identidad del
// actor la resuelve la infraestructura desde la sesion autenticada.
type Auditor interface {
	Record(ctx context.Context, entry AuditEntry) error
}

// PDFRenderer convierte un documento HTML en PDF.
type PDFRenderer interface {
	Render(ctx context.Context, html string) ([]byte, error)
}

// TransactionRunner ejecuta una funcion con atomicidad: la mutacion de
// negocio y su evento de auditoria se confirman o se revierten juntos.
type TransactionRunner interface {
	InTransaction(ctx context.Context, fn func(ctx context.Context) error) error
}

// EngineValue es un valor etiquetado tal como lo entiende el motor.
type EngineValue struct {
	Kind  string `json:"kind"`
	Value any    `json:"value,omitempty"`
}

// EvaluationRequest es lo que se envía al motor.
type EvaluationRequest struct {
	Definition    Definition             `json:"-"`
	Inputs        map[string]EngineValue `json:"inputs"`
	CorrelationID string                 `json:"correlation_id,omitempty"`
}

// EvaluationResult es lo que el motor devuelve, ya normalizado.
type EvaluationResult struct {
	Status       string                 `json:"status"`
	Results      map[string]EngineValue `json:"results"`
	Intermediate map[string]EngineValue `json:"intermediate_values"`
	Warnings     []map[string]any       `json:"warnings"`
	Provisional  []string               `json:"provisional"`
	Trace        map[string]any         `json:"trace"`
	Versions     map[string]string      `json:"versions"`
	ErrorDetail  map[string]any         `json:"error_detail,omitempty"`
	DurationMS   int32                  `json:"duration_ms"`
}

// Engine es el puerto hacia el motor de cálculo.
//
// La implementación vive en la capa de infraestructura. El dominio no sabe
// que al otro lado hay un servicio en Rust.
type Engine interface {
	Validate(ctx context.Context, definition Definition) (map[string]any, error)
	FunctionCatalog(ctx context.Context) ([]map[string]any, error)
	Evaluate(ctx context.Context, definition Definition, inputs map[string]EngineValue, correlationID string) (EvaluationResult, error)
}

// CatalogEntry es el alta mínima en el catálogo de patrones (la parte que NO
// infiere en resultados: identidad, trazabilidad, próxima calibración).
type CatalogEntry struct {
	MethodCode      string
	Equipment       string
	Code            string
	Brand           string
	Traceability    string
	Certificate     string
	UsageType       string
	NextCalibration string
}

// PatternCatalog es el puerto hacia el catálogo de patrones por método: el
// certificado imprime la PRÓXIMA calibración de cada patrón usado, que vive
// en ese catálogo (no en las tablas de referencia del método).
type PatternCatalog interface {
	// NextCalibrations devuelve código → próxima calibración (ISO) para el
	// método dado, incluido el catálogo compartido entre métodos.
	NextCalibrations(ctx context.Context, methodCode string) (map[string]string, error)
	// CreateEntry da de alta la ficha de catálogo de un patrón.
	CreateEntry(ctx context.Context, entry CatalogEntry) error
}
