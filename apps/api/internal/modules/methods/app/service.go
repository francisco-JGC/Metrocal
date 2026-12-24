// Package app contiene los casos de uso de configuración y ejecución de
// métodos de calibración.
package app

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"fmt"
	"slices"
	"strings"
	"time"

	"github.com/metrocal/platform/apps/api/internal/modules/methods/adapter/certificate"
	"github.com/metrocal/platform/apps/api/internal/modules/methods/domain"
	"github.com/metrocal/platform/apps/api/internal/platform/identity"
)

// Service orquesta la configuración y la ejecución de métodos.
type Service struct {
	repository domain.Repository
	sessions   domain.SessionRepository
	templates  domain.TemplateRepository
	engine     domain.Engine
	auditor    domain.Auditor
	tx         domain.TransactionRunner
	pdf        domain.PDFRenderer
	patterns   domain.PatternCatalog
}

// NewService construye el caso de uso con sus dependencias inyectadas.
func NewService(
	repository domain.Repository,
	sessions domain.SessionRepository,
	templates domain.TemplateRepository,
	engine domain.Engine,
	auditor domain.Auditor,
	tx domain.TransactionRunner,
	pdfRenderer domain.PDFRenderer,
	patterns domain.PatternCatalog,
) *Service {
	return &Service{
		repository: repository,
		sessions:   sessions,
		templates:  templates,
		engine:     engine,
		auditor:    auditor,
		tx:         tx,
		pdf:        pdfRenderer,
		patterns:   patterns,
	}
}

// atomic ejecuta una mutacion y su auditoria en una unica transaccion: o se
// confirman juntas o se revierten juntas. Un cambio sin rastro, o un rastro
// sin cambio, son igual de inaceptables.
func (s *Service) atomic(ctx context.Context, fn func(ctx context.Context) error) error {
	return s.tx.InTransaction(ctx, fn)
}

// audit registra la accion en la bitacora append-only. Si el registro falla,
// la operacion falla: un cambio sin rastro de auditoria no es aceptable en
// una plataforma metrologica.
func (s *Service) audit(
	ctx context.Context, action, resourceType, resourceID string, payload map[string]any,
) error {
	err := s.auditor.Record(ctx, domain.AuditEntry{
		Action:       action,
		ResourceType: resourceType,
		ResourceID:   resourceID,
		Payload:      payload,
	})
	if err != nil {
		return fmt.Errorf("la accion no se completo porque no pudo auditarse: %w", err)
	}
	return nil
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
	var method domain.Method
	err := s.atomic(ctx, func(ctx context.Context) error {
		var err error
		method, err = s.repository.CreateMethod(ctx, code, name, description)
		if err != nil {
			return err
		}
		return s.audit(ctx, "method.create", "method", method.ID,
			map[string]any{"code": code, "name": name})
	})
	if err != nil {
		return domain.Method{}, err
	}
	return method, nil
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
	profiles, err := s.repository.ListCertificateProfiles(ctx, versionID)
	if err != nil {
		return domain.Definition{}, err
	}
	return domain.Definition{
		Method:              method,
		Version:             version,
		Variables:           variables,
		ReferenceTables:     tables,
		Blocks:              blocks,
		Sections:            sections,
		CertificateProfiles: profiles,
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
	var created domain.Version
	err := s.atomic(ctx, func(ctx context.Context) error {
		var err error
		created, err = s.repository.CreateVersion(ctx, methodID, label, policy, notes)
		if err != nil {
			return err
		}
		return s.audit(ctx, "method_version.create", "method_version", created.ID,
			map[string]any{"method_id": methodID, "label": label})
	})
	if err != nil {
		return domain.Version{}, err
	}
	return created, nil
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
	var created domain.Version
	err = s.atomic(ctx, func(ctx context.Context) error {
		var err error
		created, err = s.repository.CreateVersion(
			ctx, source.Version.MethodID, label, source.Version.NumericPolicy, notes,
		)
		if err != nil {
			return err
		}
		for _, variable := range source.Variables {
			if _, err := s.repository.UpsertVariable(ctx, created.ID, variable); err != nil {
				return err
			}
		}
		for _, table := range source.ReferenceTables {
			if _, err := s.repository.UpsertReferenceTable(ctx, created.ID, table); err != nil {
				return err
			}
		}
		for _, block := range source.Blocks {
			if _, err := s.repository.UpsertBlock(ctx, created.ID, block); err != nil {
				return err
			}
		}
		for _, section := range source.Sections {
			if _, err := s.repository.UpsertSection(ctx, created.ID, section); err != nil {
				return err
			}
		}
		for _, profile := range source.CertificateProfiles {
			if _, err := s.repository.UpsertCertificateProfile(ctx, created.ID, profile); err != nil {
				return err
			}
		}
		return s.audit(ctx, "method_version.clone", "method_version", created.ID,
			map[string]any{"from_version_id": sourceVersionID, "label": label})
	})
	if err != nil {
		return domain.Version{}, err
	}
	return created, nil
}

// SetVersionStatus avanza el estado de una versión.
func (s *Service) SetVersionStatus(
	ctx context.Context, versionID string, status domain.VersionStatus, actor string, expected int32,
) (domain.Version, error) {
	var updated domain.Version
	err := s.atomic(ctx, func(ctx context.Context) error {
		var err error
		updated, err = s.repository.SetVersionStatus(ctx, versionID, status, actor, expected)
		if err != nil {
			return err
		}
		return s.audit(ctx, "method_version.set_status", "method_version", versionID,
			map[string]any{"after": status})
	})
	if err != nil {
		return domain.Version{}, err
	}
	return updated, nil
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
	// La version anterior se conserva en la bitacora junto a la nueva.
	var before *domain.Variable
	if existing, err := s.repository.ListVariables(ctx, versionID); err == nil {
		for index := range existing {
			if existing[index].Key == variable.Key && existing[index].BlockName == variable.BlockName {
				before = &existing[index]
				break
			}
		}
	}
	var stored domain.Variable
	err := s.atomic(ctx, func(ctx context.Context) error {
		var err error
		stored, err = s.repository.UpsertVariable(ctx, versionID, variable)
		if err != nil {
			return err
		}
		action := "variable.create"
		payload := map[string]any{
			"version_id": versionID,
			"block":      stored.BlockName,
			"key":        stored.Key,
			"after":      map[string]any{"formula": stored.Formula, "role": stored.Role, "unit": stored.Unit},
		}
		if before != nil {
			action = "variable.update"
			payload["before"] = map[string]any{"formula": before.Formula, "role": before.Role, "unit": before.Unit}
		}
		return s.audit(ctx, action, "method_variable", versionID+"/"+qualifiedKey(stored), payload)
	})
	if err != nil {
		return domain.Variable{}, err
	}
	return stored, nil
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
	return s.atomic(ctx, func(ctx context.Context) error {
		if err := s.repository.DeleteVariable(ctx, versionID, blockName, key); err != nil {
			return err
		}
		return s.audit(ctx, "variable.delete", "method_variable", versionID+"/"+blockName+"/"+key,
			map[string]any{"version_id": versionID, "block": blockName, "key": key})
	})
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
	var stored domain.Block
	err := s.atomic(ctx, func(ctx context.Context) error {
		var err error
		stored, err = s.repository.UpsertBlock(ctx, versionID, block)
		if err != nil {
			return err
		}
		return s.audit(ctx, "block.upsert", "method_block", versionID+"/"+stored.Name,
			map[string]any{"version_id": versionID, "after": stored})
	})
	if err != nil {
		return domain.Block{}, err
	}
	return stored, nil
}

// DeleteBlock elimina un bloque en borrador si nada depende de sus columnas.
//
// La validacion de dependencias es la misma que protege a una variable: si
// cualquier formula menciona una columna del bloque (calificada o desde el
// propio bloque), el borrado se rechaza con la lista de dependientes.
func (s *Service) DeleteBlock(ctx context.Context, versionID, name string) error {
	if err := s.requireEditable(ctx, versionID); err != nil {
		return err
	}
	variables, err := s.repository.ListVariables(ctx, versionID)
	if err != nil {
		return err
	}
	blocking := make([]string, 0)
	columns := make([]domain.Variable, 0)
	for _, variable := range variables {
		if variable.BlockName != name {
			continue
		}
		columns = append(columns, variable)
		impact, err := s.Impact(ctx, versionID, name, variable.Key)
		if err != nil {
			return err
		}
		for _, user := range impact.UsedBy {
			// Las dependencias internas del propio bloque desaparecen con el.
			if !strings.HasPrefix(user, name+"__") && !slices.Contains(blocking, user) {
				blocking = append(blocking, user)
			}
		}
	}
	if len(blocking) > 0 {
		return fmt.Errorf("%w: %s", domain.ErrVariableInUse, strings.Join(blocking, ", "))
	}
	return s.atomic(ctx, func(ctx context.Context) error {
		for _, column := range columns {
			if err := s.repository.DeleteVariable(ctx, versionID, name, column.Key); err != nil {
				return err
			}
		}
		if err := s.repository.DeleteBlock(ctx, versionID, name); err != nil {
			return err
		}
		return s.audit(ctx, "block.delete", "method_block", versionID+"/"+name,
			map[string]any{"version_id": versionID, "columns_deleted": len(columns)})
	})
}

// UpsertReferenceTable guarda una tabla de referencia.
// RegisterAmbientPattern da de alta un equipo de medición ambiental
// calculable: fila en `rng_bd_patron_c6_l10` (el libro solo admitía cinco y
// se mantenía sobrescribiendo filas; aquí el catálogo crece) más la ficha en
// el catálogo compartido entre métodos ('all'), todo auditado.
func (s *Service) RegisterAmbientPattern(
	ctx context.Context, versionID string, input domain.AmbientPatternInput,
) error {
	if err := s.requireEditable(ctx, versionID); err != nil {
		return err
	}
	definition, err := s.GetDefinition(ctx, versionID)
	if err != nil {
		return err
	}
	var ambient *domain.ReferenceTable
	for index := range definition.ReferenceTables {
		if definition.ReferenceTables[index].Name == "rng_bd_patron_c6_l10" {
			ambient = &definition.ReferenceTables[index]
			break
		}
	}
	if ambient == nil {
		return fmt.Errorf("%w: la versión no tiene la tabla de equipos ambientales "+
			"(rng_bd_patron_c6_l10)", domain.ErrInvalidPattern)
	}
	for _, row := range ambient.Rows {
		if len(row) > 0 {
			if code, ok := row[0].(string); ok && strings.TrimSpace(code) == strings.TrimSpace(input.Code) {
				return fmt.Errorf("%w: el código «%s» ya existe en la tabla ambiental",
					domain.ErrInvalidPattern, input.Code)
			}
		}
	}
	row, err := domain.BuildAmbientPatternRow(input)
	if err != nil {
		return err
	}
	equipment := strings.TrimSpace(input.Equipment)
	if equipment == "" {
		equipment = "Termo higrómetro"
	}
	updated := *ambient
	updated.Rows = append(append([][]any{}, ambient.Rows...), row)
	return s.atomic(ctx, func(ctx context.Context) error {
		if _, err := s.repository.UpsertReferenceTable(ctx, versionID, updated); err != nil {
			return err
		}
		if s.patterns == nil {
			return fmt.Errorf("el catálogo de patrones no está disponible")
		}
		// Compartido entre métodos, como en el sistema de referencia.
		if err := s.patterns.CreateEntry(ctx, domain.CatalogEntry{
			MethodCode:      "all",
			Equipment:       equipment,
			Code:            input.Code,
			Brand:           input.Brand,
			Traceability:    input.Traceability,
			Certificate:     input.Certificate,
			UsageType:       input.UsageType,
			NextCalibration: input.NextCalibration,
		}); err != nil {
			return err
		}
		return s.audit(ctx, "pattern_ambient.create", "reference_table",
			versionID+"/rng_bd_patron_c6_l10/"+input.Code, map[string]any{
				"version_id": versionID,
				"input":      input,
			})
	})
}

// RegisterCalculablePattern da de alta una masa patrón CALCULABLE: deriva
// los valores metrológicos con las fórmulas extraídas de BD Patron, añade la
// fila a `tblbd_patronmasa` de la versión (editable) y registra la ficha en
// el catálogo. Todo en una transacción y auditado con los valores derivados.
func (s *Service) RegisterCalculablePattern(
	ctx context.Context, versionID string, input domain.CalculablePatternInput,
) (domain.CalculablePatternDerived, error) {
	var derived domain.CalculablePatternDerived
	if err := s.requireEditable(ctx, versionID); err != nil {
		return derived, err
	}
	definition, err := s.GetDefinition(ctx, versionID)
	if err != nil {
		return derived, err
	}
	tables := map[string]*domain.ReferenceTable{}
	for index := range definition.ReferenceTables {
		tables[definition.ReferenceTables[index].Name] = &definition.ReferenceTables[index]
	}
	masses := tables["tblbd_patronmasa"]
	tolerance, nominals := tables["nombre_tolerancia"], tables["nombre_vnominal"]
	classes, densities := tables["nombre_clases_masas"], tables["tbl_densidadpatron"]
	if masses == nil || tolerance == nil || nominals == nil || classes == nil || densities == nil {
		return derived, fmt.Errorf("%w: la versión no tiene las tablas de BD Patron "+
			"necesarias (masas, tolerancia, nominales, clases y densidades)",
			domain.ErrInvalidPattern)
	}
	// El código no puede repetirse en la tabla de masas.
	for _, row := range masses.Rows {
		if len(row) > 1 {
			if code, ok := row[1].(string); ok && strings.TrimSpace(code) == strings.TrimSpace(input.Code) {
				return derived, fmt.Errorf("%w: el código «%s» ya existe en tblbd_patronmasa",
					domain.ErrInvalidPattern, input.Code)
			}
		}
	}

	derived, row, err := domain.DeriveMassPattern(input, *tolerance, *nominals, *classes, *densities)
	if err != nil {
		return derived, err
	}
	row[0] = float64(len(masses.Rows) + 1)

	updated := *masses
	updated.Rows = append(append([][]any{}, masses.Rows...), row)
	err = s.atomic(ctx, func(ctx context.Context) error {
		if _, err := s.repository.UpsertReferenceTable(ctx, versionID, updated); err != nil {
			return err
		}
		if s.patterns == nil {
			return fmt.Errorf("el catálogo de patrones no está disponible")
		}
		if err := s.patterns.CreateEntry(ctx, domain.CatalogEntry{
			MethodCode:      definition.Method.Code,
			Equipment:       "Masa Patrón",
			Code:            input.Code,
			Brand:           input.Brand,
			Traceability:    input.Traceability,
			Certificate:     input.Certificate,
			UsageType:       input.UsageType,
			NextCalibration: input.NextCalibration,
		}); err != nil {
			return err
		}
		return s.audit(ctx, "pattern_calculable.create", "reference_table",
			versionID+"/tblbd_patronmasa/"+input.Code, map[string]any{
				"version_id": versionID,
				"input":      input,
				"derived":    derived,
			})
	})
	if err != nil {
		return derived, err
	}
	return derived, nil
}

func (s *Service) UpsertReferenceTable(
	ctx context.Context, versionID string, table domain.ReferenceTable,
) (domain.ReferenceTable, error) {
	if err := s.requireEditable(ctx, versionID); err != nil {
		return domain.ReferenceTable{}, err
	}
	var stored domain.ReferenceTable
	err := s.atomic(ctx, func(ctx context.Context) error {
		var err error
		stored, err = s.repository.UpsertReferenceTable(ctx, versionID, table)
		if err != nil {
			return err
		}
		// Las filas pueden ser miles: la bitacora guarda identidad y tamano.
		return s.audit(ctx, "reference_table.upsert", "reference_table", versionID+"/"+stored.Name,
			map[string]any{
				"version_id":    versionID,
				"table_version": stored.TableVersion,
				"columns":       len(stored.Columns),
				"rows":          len(stored.Rows),
			})
	})
	if err != nil {
		return domain.ReferenceTable{}, err
	}
	return stored, nil
}

// UpsertSection guarda una sección del formulario de captura.
func (s *Service) UpsertSection(
	ctx context.Context, versionID string, section domain.FormSection,
) (domain.FormSection, error) {
	if err := s.requireEditable(ctx, versionID); err != nil {
		return domain.FormSection{}, err
	}
	var stored domain.FormSection
	err := s.atomic(ctx, func(ctx context.Context) error {
		var err error
		stored, err = s.repository.UpsertSection(ctx, versionID, section)
		if err != nil {
			return err
		}
		return s.audit(ctx, "form_section.upsert", "form_section", versionID+"/"+stored.Key,
			map[string]any{"version_id": versionID, "after": stored})
	})
	if err != nil {
		return domain.FormSection{}, err
	}
	return stored, nil
}

// Validate compila la definición en el motor sin ejecutarla.
// PreviewFormula evalua una formula con datos de ejemplo SIN persistir nada.
//
// La formula se evalua dentro de la definicion real de la version (puede
// referenciar sus variables y tablas): se añade como una variable temporal de
// resultado y se ejecuta el metodo completo con las entradas de ejemplo. El
// nombre temporal no puede existir en la definicion.
func (s *Service) PreviewFormula(
	ctx context.Context, versionID, formula, baseRunID string,
	inputs map[string]domain.EngineValue,
) (map[string]any, error) {
	definition, err := s.GetDefinition(ctx, versionID)
	if err != nil {
		return nil, err
	}
	// Con una ejecucion base, sus entradas son el contexto y las del usuario
	// las sobreescriben: la formula se prueba sobre datos reales completos.
	if baseRunID != "" {
		base, err := s.sessions.GetRun(ctx, baseRunID)
		if err != nil {
			return nil, err
		}
		merged := make(map[string]domain.EngineValue, len(base.Inputs)+len(inputs))
		for key, value := range base.Inputs {
			merged[key] = value
		}
		for key, value := range inputs {
			merged[key] = value
		}
		inputs = merged
	}
	const previewKey = "vista_previa_tmp"
	for _, variable := range definition.Variables {
		if variable.Key == previewKey {
			return nil, fmt.Errorf("%w: el nombre %q esta reservado", domain.ErrInvalidKey, previewKey)
		}
	}
	definition.Variables = append(definition.Variables, domain.Variable{
		Key:             previewKey,
		Role:            domain.RoleResult,
		DataType:        domain.TypeNumber,
		Formula:         formula,
		PendingApproval: true,
	})
	// La vista previa es exploratoria: las columnas de bloque que no se
	// aporten se rellenan con ausentes hasta la cuadricula minima, igual que
	// las filas vacias de la hoja original. Nada se persiste.
	if inputs == nil {
		inputs = map[string]domain.EngineValue{}
	}
	for _, block := range definition.Blocks {
		for _, variable := range definition.Variables {
			if variable.BlockName != block.Name || variable.Role != domain.RoleInput {
				continue
			}
			qualified := block.Name + "__" + variable.Key
			if _, provided := inputs[qualified]; provided {
				continue
			}
			cells := make([]domain.EngineValue, block.MinRows)
			for index := range cells {
				cells[index] = domain.EngineValue{Kind: "missing"}
			}
			inputs[qualified] = domain.EngineValue{Kind: "array", Value: cells}
		}
	}
	result, err := s.engine.Evaluate(ctx, definition, inputs, "vista-previa")
	if err != nil {
		return nil, err
	}
	response := map[string]any{"status": result.Status}
	if result.Status != "ok" {
		response["error_detail"] = result.ErrorDetail
		return response, nil
	}
	if value, found := result.Results[previewKey]; found {
		response["value"] = value
	} else if value, found := result.Intermediate[previewKey]; found {
		response["value"] = value
	}
	// Solo las advertencias de la formula en prueba interesan aqui.
	warnings := make([]map[string]any, 0)
	for _, warning := range result.Warnings {
		if context, _ := warning["context"].(string); strings.Contains(context, previewKey) {
			warnings = append(warnings, warning)
		}
	}
	response["warnings"] = warnings
	return response, nil
}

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
	var session domain.Session
	err := s.atomic(ctx, func(ctx context.Context) error {
		var err error
		session, err = s.sessions.SaveInputs(ctx, sessionID, inputs, "captured")
		if err != nil {
			return err
		}
		// Las mediciones completas viven en la sesion; la bitacora registra
		// que campos cambiaron y cuantos, sin duplicar los valores.
		keys := make([]string, 0, len(inputs))
		for key := range inputs {
			keys = append(keys, key)
		}
		slices.Sort(keys)
		return s.audit(ctx, "session.save_inputs", "calibration_session", sessionID,
			map[string]any{"fields": keys, "count": len(keys)})
	})
	if err != nil {
		return domain.Session{}, err
	}
	return session, nil
}

// certificatePrefix deriva la letra de la serie del código del método:
// NI-MCIT-B-01 → B. Sin letra reconocible no se asigna numeración.
func certificatePrefix(methodCode string) string {
	parts := strings.Split(methodCode, "-")
	if len(parts) >= 3 && len(parts[2]) >= 1 && len(parts[2]) <= 3 {
		return strings.ToUpper(parts[2])
	}
	return ""
}

// ReviewSession marca la sesión como revisada por el metrólogo autenticado y
// le asigna número de la serie anual (NI-MC-B-0001-2026) si no traía uno.
//
// La identidad sale SIEMPRE de la sesión autenticada (nunca del cuerpo de la
// petición) y la revisión es idempotente: una sesión ya revisada se devuelve
// tal cual. El certificado sigue siendo BORRADOR: la emisión es de Metrocal.
func (s *Service) ReviewSession(ctx context.Context, sessionID string) (domain.Session, error) {
	principal, ok := identity.FromContext(ctx)
	if !ok {
		return domain.Session{}, fmt.Errorf("%w: revisión sin identidad autenticada", domain.ErrNotFound)
	}
	current, err := s.sessions.GetSession(ctx, sessionID)
	if err != nil {
		return domain.Session{}, err
	}
	if current.ReviewedAt != nil {
		return current, nil
	}
	definition, err := s.GetDefinition(ctx, current.VersionID)
	if err != nil {
		return domain.Session{}, err
	}

	var reviewed domain.Session
	err = s.atomic(ctx, func(ctx context.Context) error {
		number := current.CertificateNumber
		if number == "" {
			prefix := certificatePrefix(definition.Method.Code)
			if prefix == "" {
				return fmt.Errorf("%w: el código %q no permite derivar la serie",
					domain.ErrInvalidKey, definition.Method.Code)
			}
			year := int32(time.Now().UTC().Year())
			index, err := s.sessions.NextCertificateIndex(ctx, prefix, year)
			if err != nil {
				return err
			}
			number = fmt.Sprintf("NI-MC-%s-%04d-%d", prefix, index, year)
		}
		var err error
		reviewed, err = s.sessions.ReviewSession(ctx, sessionID, principal.Label, number)
		if err != nil {
			return err
		}
		return s.audit(ctx, "session.review", "calibration_session", sessionID,
			map[string]any{
				"certificate_number": reviewed.CertificateNumber,
				"status":             reviewed.Status,
			})
	})
	if err != nil {
		return domain.Session{}, err
	}
	return reviewed, nil
}

// ListSessionRuns devuelve las ejecuciones de una sesión de calibración.
func (s *Service) ListSessionRuns(ctx context.Context, sessionID string) ([]domain.Run, error) {
	return s.sessions.ListRunsBySession(ctx, sessionID)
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
	var stored domain.Run
	err = s.atomic(ctx, func(ctx context.Context) error {
		var err error
		stored, err = s.sessions.CreateRun(ctx, run)
		if err != nil {
			return err
		}
		if options.SessionID != "" && result.Status == "ok" {
			if _, err := s.sessions.SaveInputs(ctx, options.SessionID, inputs, "calculated"); err != nil {
				return err
			}
		}
		return s.audit(ctx, "run.execute", "calibration_run", stored.ID, map[string]any{
			"version_id": stored.VersionID,
			"session_id": options.SessionID,
			"status":     stored.Status,
		})
	})
	if err != nil {
		return domain.Run{}, err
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
// UpsertCertificateProfile guarda un perfil de certificado (configuracion
// versionada) de una version en borrador.
func (s *Service) UpsertCertificateProfile(
	ctx context.Context, versionID string, profile domain.CertificateProfile,
) (domain.CertificateProfile, error) {
	if err := s.requireEditable(ctx, versionID); err != nil {
		return domain.CertificateProfile{}, err
	}
	if strings.TrimSpace(profile.Name) == "" {
		return domain.CertificateProfile{}, fmt.Errorf(
			"%w: el perfil necesita nombre", domain.ErrInvalidKey)
	}
	var stored domain.CertificateProfile
	err := s.atomic(ctx, func(ctx context.Context) error {
		var err error
		stored, err = s.repository.UpsertCertificateProfile(ctx, versionID, profile)
		if err != nil {
			return err
		}
		return s.audit(ctx, "certificate_profile.upsert", "certificate_profile",
			versionID+"/"+stored.Name,
			map[string]any{"version_id": versionID, "blocks": len(stored.Blocks)})
	})
	if err != nil {
		return domain.CertificateProfile{}, err
	}
	return stored, nil
}

// ListCertificateProfiles enumera los perfiles de una version.
func (s *Service) ListCertificateProfiles(
	ctx context.Context, versionID string,
) ([]domain.CertificateProfile, error) {
	return s.repository.ListCertificateProfiles(ctx, versionID)
}

// ExportRun produce el paquete reproducible para contrastar una ejecucion
// contra el libro original recalculado: cada valor con su variable, su papel,
// su unidad y la coordenada original de la que procede la regla. No afirma
// equivalencia: es la mitad de la comparacion que corresponde al motor.
func (s *Service) ExportRun(ctx context.Context, runID string) (map[string]any, error) {
	run, err := s.sessions.GetRun(ctx, runID)
	if err != nil {
		return nil, err
	}
	definition, err := s.GetDefinition(ctx, run.VersionID)
	if err != nil {
		return nil, err
	}
	type exportedValue struct {
		Key     string             `json:"key"`
		Block   string             `json:"block,omitempty"`
		Role    string             `json:"role"`
		Unit    string             `json:"unit,omitempty"`
		Sheet   string             `json:"sheet,omitempty"`
		Cell    string             `json:"cell,omitempty"`
		Value   domain.EngineValue `json:"value"`
		Formula string             `json:"formula,omitempty"`
		Pending bool               `json:"pending_approval"`
	}
	values := make([]exportedValue, 0, len(definition.Variables))
	for _, variable := range definition.Variables {
		key := qualifiedKey(variable)
		held, found := run.Intermediate[key]
		if !found {
			held, found = run.Results[key]
		}
		if !found {
			held, found = run.Inputs[key]
		}
		if !found {
			continue
		}
		exported := exportedValue{
			Key:     key,
			Block:   variable.BlockName,
			Role:    string(variable.Role),
			Unit:    variable.Unit,
			Value:   held,
			Formula: variable.Formula,
			Pending: variable.PendingApproval,
		}
		if variable.Provenance != nil {
			exported.Sheet = variable.Provenance.Sheet
			exported.Cell = variable.Provenance.Cell
		}
		values = append(values, exported)
	}
	return map[string]any{
		"schema": "metrocal/run-export/1",
		"statement": "Exportacion para contraste contra el libro original " +
			"recalculado. NO constituye una afirmacion de equivalencia.",
		"run_id":         run.ID,
		"status":         run.Status,
		"executed_at":    run.CreatedAt,
		"method_code":    definition.Method.Code,
		"version_id":     run.VersionID,
		"version_label":  definition.Version.Label,
		"numeric_policy": definition.Version.NumericPolicy,
		"engine_versions": map[string]string{
			"engine":    run.EngineVersion,
			"core":      run.CoreVersion,
			"functions": run.FunctionsVersion,
		},
		"values": values,
	}, nil
}

func (s *Service) CertificateHTML(ctx context.Context, runID, profileName string) (string, error) {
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
	// Con perfil configurado, el documento se construye desde sus bloques;
	// sin perfil, con la presentacion generica. En ambos casos la marca de
	// BORRADOR es obligatoria y la pone el renderizador, no el perfil.
	if profileName != "" {
		profile, err := s.repository.GetCertificateProfile(ctx, run.VersionID, profileName)
		if err != nil {
			return "", err
		}
		// Próxima calibración de cada patrón, desde el catálogo por método.
		// Sin catálogo disponible el certificado imprime «—», jamás otra
		// fecha en su lugar.
		nextCalibrations := map[string]string{}
		if s.patterns != nil {
			if fetched, err := s.patterns.NextCalibrations(ctx, definition.Method.Code); err == nil {
				nextCalibrations = fetched
			}
		}
		return certificate.RenderProfileString(
			certificate.BuildProfile(run, definition, session, profile, nextCalibrations),
		)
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
	var draft domain.CertificateDraft
	err := s.atomic(ctx, func(ctx context.Context) error {
		var err error
		draft, err = s.sessions.CreateCertificateDraft(ctx, domain.CertificateDraft{
			RunID:      runID,
			Profile:    profile,
			PDFSHA256:  sha256,
			PDFBytes:   size,
			StorageKey: storageKey,
		})
		if err != nil {
			return err
		}
		return s.audit(ctx, "certificate_draft.register", "certificate_draft", draft.ID,
			map[string]any{"run_id": runID, "profile": profile, "pdf_sha256": sha256})
	})
	if err != nil {
		return domain.CertificateDraft{}, err
	}
	return draft, nil
}

// ListCertificateDrafts devuelve los borradores de una ejecución.
// GenerateCertificatePDF genera el PDF de una ejecucion con un perfil,
// lo persiste con su hash y lo registra en la bitacora, todo atomico. El
// documento procede EXACTAMENTE del HTML del certificado de esa ejecucion.
func (s *Service) GenerateCertificatePDF(
	ctx context.Context, runID, profileName string,
) (domain.CertificateDraft, error) {
	html, err := s.CertificateHTML(ctx, runID, profileName)
	if err != nil {
		return domain.CertificateDraft{}, err
	}
	content, err := s.pdf.Render(ctx, html)
	if err != nil {
		return domain.CertificateDraft{}, err
	}
	digest := sha256.Sum256(content)
	profile := profileName
	if profile == "" {
		profile = "generico"
	}
	var draft domain.CertificateDraft
	err = s.atomic(ctx, func(ctx context.Context) error {
		var err error
		draft, err = s.sessions.CreateCertificateDraft(ctx, domain.CertificateDraft{
			RunID:      runID,
			Profile:    profile,
			PDFSHA256:  hex.EncodeToString(digest[:]),
			PDFBytes:   int32(len(content)),
			StorageKey: "db",
			PDFContent: content,
		})
		if err != nil {
			return err
		}
		return s.audit(ctx, "certificate_draft.generate", "certificate_draft", draft.ID,
			map[string]any{"run_id": runID, "profile": profile,
				"pdf_sha256": hex.EncodeToString(digest[:])})
	})
	if err != nil {
		return domain.CertificateDraft{}, err
	}
	draft.PDFContent = nil
	return draft, nil
}

// CertificateDraftPDF devuelve el PDF persistido para su descarga.
func (s *Service) CertificateDraftPDF(ctx context.Context, draftID string) (domain.CertificateDraft, error) {
	return s.sessions.GetCertificateDraftContent(ctx, draftID)
}

func (s *Service) ListCertificateDrafts(
	ctx context.Context, runID string,
) ([]domain.CertificateDraft, error) {
	return s.sessions.ListCertificateDrafts(ctx, runID)
}
