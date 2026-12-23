// Package app contiene los casos de uso de configuración y ejecución de
// métodos de calibración.
package app

import (
	"context"
	"errors"
	"fmt"
	"slices"
	"strings"

	"github.com/metrocal/platform/apps/api/internal/modules/methods/adapter/certificate"
	"github.com/metrocal/platform/apps/api/internal/modules/methods/domain"
)

// Service orquesta la configuración y la ejecución de métodos.
type Service struct {
	repository domain.Repository
	sessions   domain.SessionRepository
	engine     domain.Engine
}

// NewService construye el caso de uso con sus dependencias inyectadas.
func NewService(
	repository domain.Repository,
	sessions domain.SessionRepository,
	engine domain.Engine,
) *Service {
	return &Service{repository: repository, sessions: sessions, engine: engine}
}

// ListMethods devuelve el catálogo de métodos.
func (s *Service) ListMethods(ctx context.Context) ([]domain.Method, error) {
	return s.repository.ListMethods(ctx)
}

// GetMethodByCode busca un método por código.
func (s *Service) GetMethodByCode(ctx context.Context, code string) (domain.Method, error) {
	return s.repository.GetMethodByCode(ctx, code)
}

// CreateMethod registra un método nuevo en el catálogo.
func (s *Service) CreateMethod(ctx context.Context, code, name, description string) (domain.Method, error) {
	code = strings.ToUpper(strings.TrimSpace(code))
	if code == "" || strings.TrimSpace(name) == "" {
		return domain.Method{}, fmt.Errorf("%w: el código y el nombre son obligatorios", domain.ErrInvalidKey)
	}
	if existing, err := s.repository.GetMethodByCode(ctx, code); err == nil {
		return existing, nil
	}
	return s.repository.CreateMethod(ctx, code, name, description)
}

// ListVersions devuelve las versiones de un método.
func (s *Service) ListVersions(ctx context.Context, methodID string) ([]domain.Version, error) {
	return s.repository.ListVersions(ctx, methodID)
}

// GetDefinition reúne todo lo que define una versión.
func (s *Service) GetDefinition(ctx context.Context, versionID string) (domain.Definition, error) {
	version, err := s.repository.GetVersion(ctx, versionID)
	if err != nil {
		return domain.Definition{}, err
	}
	methods, err := s.repository.ListMethods(ctx)
	if err != nil {
		return domain.Definition{}, err
	}
	var method domain.Method
	for _, candidate := range methods {
		if candidate.ID == version.MethodID {
			method = candidate
			break
		}
	}
	variables, err := s.repository.ListVariables(ctx, versionID)
	if err != nil {
		return domain.Definition{}, err
	}
	tables, err := s.repository.ListReferenceTables(ctx, versionID)
	if err != nil {
		return domain.Definition{}, err
	}
	sections, err := s.repository.ListSections(ctx, versionID)
	if err != nil {
		return domain.Definition{}, err
	}
	blocks, err := s.repository.ListBlocks(ctx, versionID)
	if err != nil {
		return domain.Definition{}, err
	}
	return domain.Definition{
		Method:          method,
		Version:         version,
		Variables:       variables,
		ReferenceTables: tables,
		Blocks:          blocks,
		Sections:        sections,
	}, nil
}

// CreateDraftVersion crea una versión nueva en borrador.
func (s *Service) CreateDraftVersion(
	ctx context.Context, methodID, label string, policy map[string]any, notes string,
) (domain.Version, error) {
	if strings.TrimSpace(label) == "" {
		return domain.Version{}, fmt.Errorf("%w: la etiqueta de versión es obligatoria", domain.ErrInvalidKey)
	}
	if policy == nil {
		policy = map[string]any{"id": "binary64-sin-redondeo-intermedio-v1"}
	}
	return s.repository.CreateVersion(ctx, methodID, label, policy, notes)
}

// CloneVersion copia una versión completa en un borrador nuevo.
//
// Es la vía para modificar una versión aprobada: nunca se edita en el sitio.
func (s *Service) CloneVersion(
	ctx context.Context, sourceVersionID, label, notes string,
) (domain.Version, error) {
	source, err := s.GetDefinition(ctx, sourceVersionID)
	if err != nil {
		return domain.Version{}, err
	}
	created, err := s.repository.CreateVersion(
		ctx, source.Version.MethodID, label, source.Version.NumericPolicy, notes,
	)
	if err != nil {
		return domain.Version{}, err
	}
	for _, variable := range source.Variables {
		if _, err := s.repository.UpsertVariable(ctx, created.ID, variable); err != nil {
			return domain.Version{}, err
		}
	}
	for _, table := range source.ReferenceTables {
		if _, err := s.repository.UpsertReferenceTable(ctx, created.ID, table); err != nil {
			return domain.Version{}, err
		}
	}
	for _, block := range source.Blocks {
		if _, err := s.repository.UpsertBlock(ctx, created.ID, block); err != nil {
			return domain.Version{}, err
		}
	}
	for _, section := range source.Sections {
		if _, err := s.repository.UpsertSection(ctx, created.ID, section); err != nil {
			return domain.Version{}, err
		}
	}
	return created, nil
}

// SetVersionStatus avanza el estado de una versión.
func (s *Service) SetVersionStatus(
	ctx context.Context, versionID string, status domain.VersionStatus, actor string, expected int32,
) (domain.Version, error) {
	return s.repository.SetVersionStatus(ctx, versionID, status, actor, expected)
}

// ListVariables devuelve las variables de una versión.
func (s *Service) ListVariables(ctx context.Context, versionID string) ([]domain.Variable, error) {
	return s.repository.ListVariables(ctx, versionID)
}

// requireEditable impide modificar una versión aprobada.
func (s *Service) requireEditable(ctx context.Context, versionID string) error {
	version, err := s.repository.GetVersion(ctx, versionID)
	if err != nil {
		return err
	}
	if !version.Status.IsEditable() {
		return fmt.Errorf("%w (estado %s)", domain.ErrVersionApproved, version.Status)
	}
	return nil
}

// UpsertVariable crea o modifica una variable de una versión en borrador.
func (s *Service) UpsertVariable(
	ctx context.Context, versionID string, variable domain.Variable,
) (domain.Variable, error) {
	if err := s.requireEditable(ctx, versionID); err != nil {
		return domain.Variable{}, err
	}
	if err := domain.ValidateVariableKey(variable.Key); err != nil {
		return domain.Variable{}, fmt.Errorf("%w: %q", err, variable.Key)
	}
	if variable.Role.IsDerived() && strings.TrimSpace(variable.Formula) == "" {
		return domain.Variable{}, fmt.Errorf(
			"%w: una variable derivada debe declarar fórmula", domain.ErrInvalidKey,
		)
	}
	return s.repository.UpsertVariable(ctx, versionID, variable)
}

// DependencyImpact describe a qué afecta tocar una variable.
type DependencyImpact struct {
	Variable  string   `json:"variable"`
	UsedBy    []string `json:"used_by"`
	DependsOn []string `json:"depends_on"`
}

// Impact calcula qué fórmulas usan una variable.
//
// Las dependencias se obtienen del texto de las fórmulas; la validación
// autoritativa la hace el motor al compilar.
func (s *Service) Impact(ctx context.Context, versionID, blockName, key string) (DependencyImpact, error) {
	variables, err := s.repository.ListVariables(ctx, versionID)
	if err != nil {
		return DependencyImpact{}, err
	}
	// Una columna de bloque se menciona sin calificar dentro de su propio
	// bloque y como `bloque__columna` desde cualquier otra fórmula.
	mentioned := func(variable domain.Variable, target domain.Variable) bool {
		if variable.Formula == "" {
			return false
		}
		if target.BlockName != "" && mentions(variable.Formula, target.BlockName+"__"+target.Key) {
			return true
		}
		if target.BlockName == variable.BlockName && mentions(variable.Formula, target.Key) {
			return true
		}
		// Un escalar también es visible sin calificar desde las columnas.
		return target.BlockName == "" && mentions(variable.Formula, target.Key)
	}
	same := func(v domain.Variable) bool { return v.Key == key && v.BlockName == blockName }
	target := domain.Variable{Key: key, BlockName: blockName}
	impact := DependencyImpact{Variable: key, UsedBy: []string{}, DependsOn: []string{}}
	for _, variable := range variables {
		if mentioned(variable, target) && !same(variable) {
			impact.UsedBy = append(impact.UsedBy, qualifiedKey(variable))
		}
		if same(variable) {
			for _, candidate := range variables {
				if !same(candidate) && mentioned(variable, candidate) {
					impact.DependsOn = append(impact.DependsOn, qualifiedKey(candidate))
				}
			}
		}
	}
	slices.Sort(impact.UsedBy)
	slices.Sort(impact.DependsOn)
	return impact, nil
}

// qualifiedKey es el nombre con el que el motor publica la variable.
func qualifiedKey(variable domain.Variable) string {
	if variable.BlockName == "" {
		return variable.Key
	}
	return variable.BlockName + "__" + variable.Key
}

// mentions indica si una fórmula referencia un identificador completo.
func mentions(formula, key string) bool {
	runes := []rune(formula)
	target := []rune(key)
	for index := 0; index+len(target) <= len(runes); index++ {
		if string(runes[index:index+len(target)]) != key {
			continue
		}
		leftOK := index == 0 || !isIdentifierRune(runes[index-1])
		rightIndex := index + len(target)
		rightOK := rightIndex >= len(runes) || !isIdentifierRune(runes[rightIndex])
		if leftOK && rightOK {
			return true
		}
	}
	return false
}

func isIdentifierRune(value rune) bool {
	return value == '_' ||
		(value >= 'a' && value <= 'z') ||
		(value >= 'A' && value <= 'Z') ||
		(value >= '0' && value <= '9')
}

// DeleteVariable elimina una variable si nadie depende de ella.
func (s *Service) DeleteVariable(ctx context.Context, versionID, blockName, key string) error {
	if err := s.requireEditable(ctx, versionID); err != nil {
		return err
	}
	impact, err := s.Impact(ctx, versionID, blockName, key)
	if err != nil {
		return err
	}
	if len(impact.UsedBy) > 0 {
		return fmt.Errorf("%w: %s", domain.ErrVariableInUse, strings.Join(impact.UsedBy, ", "))
	}
	return s.repository.DeleteVariable(ctx, versionID, blockName, key)
}

// UpsertBlock guarda un bloque repetible de una versión en borrador.
func (s *Service) UpsertBlock(
	ctx context.Context, versionID string, block domain.Block,
) (domain.Block, error) {
	if err := s.requireEditable(ctx, versionID); err != nil {
		return domain.Block{}, err
	}
	if err := domain.ValidateVariableKey(block.Name); err != nil {
		return domain.Block{}, fmt.Errorf("%w: %q", err, block.Name)
	}
	return s.repository.UpsertBlock(ctx, versionID, block)
}

// UpsertReferenceTable guarda una tabla de referencia.
func (s *Service) UpsertReferenceTable(
	ctx context.Context, versionID string, table domain.ReferenceTable,
) (domain.ReferenceTable, error) {
	if err := s.requireEditable(ctx, versionID); err != nil {
		return domain.ReferenceTable{}, err
	}
	return s.repository.UpsertReferenceTable(ctx, versionID, table)
}

// UpsertSection guarda una sección del formulario de captura.
func (s *Service) UpsertSection(
	ctx context.Context, versionID string, section domain.FormSection,
) (domain.FormSection, error) {
	if err := s.requireEditable(ctx, versionID); err != nil {
		return domain.FormSection{}, err
	}
	return s.repository.UpsertSection(ctx, versionID, section)
}

// Validate compila la definición en el motor sin ejecutarla.
func (s *Service) Validate(ctx context.Context, versionID string) (map[string]any, error) {
	definition, err := s.GetDefinition(ctx, versionID)
	if err != nil {
		return nil, err
	}
	return s.engine.Validate(ctx, definition)
}

// --- sesiones y ejecución --------------------------------------------------

// CreateSession abre una sesión de captura.
func (s *Service) CreateSession(ctx context.Context, session domain.Session) (domain.Session, error) {
	if _, err := s.repository.GetVersion(ctx, session.VersionID); err != nil {
		return domain.Session{}, err
	}
	if session.Inputs == nil {
		session.Inputs = map[string]domain.EngineValue{}
	}
	return s.sessions.CreateSession(ctx, session)
}

// GetSession devuelve una sesión.
func (s *Service) GetSession(ctx context.Context, id string) (domain.Session, error) {
	return s.sessions.GetSession(ctx, id)
}

// ListSessions devuelve las sesiones más recientes.
func (s *Service) ListSessions(ctx context.Context, limit, offset int32) ([]domain.Session, error) {
	if limit <= 0 || limit > 200 {
		limit = 50
	}
	return s.sessions.ListSessions(ctx, limit, offset)
}

// SaveInputs guarda las mediciones capturadas, como borrador.
func (s *Service) SaveInputs(
	ctx context.Context, sessionID string, inputs map[string]domain.EngineValue,
) (domain.Session, error) {
	return s.sessions.SaveInputs(ctx, sessionID, inputs, "captured")
}

// ExecuteOptions configura una ejecución.
type ExecuteOptions struct {
	// SessionID vacío indica una prueba de laboratorio.
	SessionID string
	VersionID string
	// Inputs sustituye a los de la sesión cuando se indican.
	Inputs        map[string]domain.EngineValue
	CorrelationID string
}

// Execute ejecuta el método en el motor y persiste la ejecución.
//
// Un error de cálculo **no** se descarta: se persiste con su detalle para
// poder auditarlo. Lo que no ocurre nunca es sustituir un resultado por cero.
func (s *Service) Execute(ctx context.Context, options ExecuteOptions) (domain.Run, error) {
	versionID := options.VersionID
	inputs := options.Inputs
	kind := domain.RunLaboratory

	if options.SessionID != "" {
		session, err := s.sessions.GetSession(ctx, options.SessionID)
		if err != nil {
			return domain.Run{}, err
		}
		versionID = session.VersionID
		kind = domain.RunCalibration
		if inputs == nil {
			inputs = session.Inputs
		}
	}
	if versionID == "" {
		return domain.Run{}, errors.New("hace falta una sesión o una versión de método")
	}
	if inputs == nil {
		inputs = map[string]domain.EngineValue{}
	}

	definition, err := s.GetDefinition(ctx, versionID)
	if err != nil {
		return domain.Run{}, err
	}

	result, err := s.engine.Evaluate(ctx, definition, inputs, options.CorrelationID)
	if err != nil {
		return domain.Run{}, fmt.Errorf("el motor de cálculo no respondió: %w", err)
	}

	run := domain.Run{
		SessionID:        options.SessionID,
		VersionID:        versionID,
		Kind:             kind,
		Status:           result.Status,
		EngineVersion:    result.Versions["engine"],
		CoreVersion:      result.Versions["core"],
		FunctionsVersion: result.Versions["functions"],
		Inputs:           inputs,
		Results:          result.Results,
		Intermediate:     result.Intermediate,
		Warnings:         result.Warnings,
		Provisional:      result.Provisional,
		Trace:            result.Trace,
		ErrorDetail:      result.ErrorDetail,
		DurationMS:       result.DurationMS,
	}
	stored, err := s.sessions.CreateRun(ctx, run)
	if err != nil {
		return domain.Run{}, err
	}

	if options.SessionID != "" && result.Status == "ok" {
		if _, err := s.sessions.SaveInputs(ctx, options.SessionID, inputs, "calculated"); err != nil {
			return stored, err
		}
	}
	return stored, nil
}

// GetRun devuelve una ejecución persistida.
func (s *Service) GetRun(ctx context.Context, id string) (domain.Run, error) {
	return s.sessions.GetRun(ctx, id)
}

// ListRuns devuelve el historial de ejecuciones de una versión.
func (s *Service) ListRuns(ctx context.Context, versionID string, limit int32) ([]domain.Run, error) {
	if limit <= 0 || limit > 200 {
		limit = 50
	}
	return s.sessions.ListRunsByVersion(ctx, versionID, limit)
}

// Difference describe el cambio de una variable entre dos ejecuciones.
type Difference struct {
	Variable   string  `json:"variable"`
	Before     any     `json:"before"`
	After      any     `json:"after"`
	Absolute   float64 `json:"absolute_difference,omitempty"`
	Relative   float64 `json:"relative_difference,omitempty"`
	Comparable bool    `json:"comparable"`
}

// Compare contrasta dos ejecuciones variable a variable.
//
// No modifica nada: las ejecuciones históricas son inmutables.
func (s *Service) Compare(ctx context.Context, beforeID, afterID string) ([]Difference, error) {
	before, err := s.sessions.GetRun(ctx, beforeID)
	if err != nil {
		return nil, err
	}
	after, err := s.sessions.GetRun(ctx, afterID)
	if err != nil {
		return nil, err
	}

	keys := map[string]struct{}{}
	for key := range before.Intermediate {
		keys[key] = struct{}{}
	}
	for key := range after.Intermediate {
		keys[key] = struct{}{}
	}
	ordered := make([]string, 0, len(keys))
	for key := range keys {
		ordered = append(ordered, key)
	}
	slices.Sort(ordered)

	differences := make([]Difference, 0)
	for _, key := range ordered {
		previous, hadPrevious := before.Intermediate[key]
		current, hasCurrent := after.Intermediate[key]
		if hadPrevious && hasCurrent && sameValue(previous, current) {
			continue
		}
		difference := Difference{Variable: key, Before: previous.Value, After: current.Value}
		previousNumber, okPrevious := previous.Value.(float64)
		currentNumber, okCurrent := current.Value.(float64)
		if okPrevious && okCurrent {
			difference.Comparable = true
			difference.Absolute = currentNumber - previousNumber
			if previousNumber != 0 {
				difference.Relative = difference.Absolute / previousNumber
			}
		}
		differences = append(differences, difference)
	}
	return differences, nil
}

func sameValue(left, right domain.EngineValue) bool {
	return left.Kind == right.Kind && fmt.Sprint(left.Value) == fmt.Sprint(right.Value)
}

// FunctionCatalog devuelve el catálogo de funciones autorizadas del motor.
//
// Alimenta el autocompletado del editor de fórmulas: el metrólogo ve
// exactamente lo que el motor sabe ejecutar, ni más ni menos.
func (s *Service) FunctionCatalog(ctx context.Context) ([]map[string]any, error) {
	return s.engine.FunctionCatalog(ctx)
}

// CertificateHTML genera el documento preliminar de una ejecución.
//
// Siempre lleva la advertencia de borrador: ningún método está aprobado, de
// modo que la plataforma no puede emitir un certificado oficial.
func (s *Service) CertificateHTML(ctx context.Context, runID string) (string, error) {
	run, err := s.sessions.GetRun(ctx, runID)
	if err != nil {
		return "", err
	}
	definition, err := s.GetDefinition(ctx, run.VersionID)
	if err != nil {
		return "", err
	}
	var session *domain.Session
	if run.SessionID != "" {
		found, err := s.sessions.GetSession(ctx, run.SessionID)
		if err == nil {
			session = &found
		}
	}
	return certificate.RenderString(certificate.Build(run, definition, session))
}

// RegisterCertificateDraft deja constancia de un PDF generado.
//
// Guarda su hash y su relación con la ejecución. El campo `official` está
// forzado a falso por una restricción de la base de datos.
func (s *Service) RegisterCertificateDraft(
	ctx context.Context, runID, profile, sha256 string, size int32, storageKey string,
) (domain.CertificateDraft, error) {
	if _, err := s.sessions.GetRun(ctx, runID); err != nil {
		return domain.CertificateDraft{}, err
	}
	return s.sessions.CreateCertificateDraft(ctx, domain.CertificateDraft{
		RunID:      runID,
		Profile:    profile,
		PDFSHA256:  sha256,
		PDFBytes:   size,
		StorageKey: storageKey,
	})
}

// ListCertificateDrafts devuelve los borradores de una ejecución.
func (s *Service) ListCertificateDrafts(
	ctx context.Context, runID string,
) ([]domain.CertificateDraft, error) {
	return s.sessions.ListCertificateDrafts(ctx, runID)
}
