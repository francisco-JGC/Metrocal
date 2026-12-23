package app

import (
	"context"
	"fmt"
	"slices"
	"strings"

	"github.com/metrocal/platform/apps/api/internal/modules/methods/domain"
)

// VariableRef identifica una variable por su identidad completa.
type VariableRef struct {
	BlockName string `json:"block_name"`
	Key       string `json:"key"`
}

// ExtractTemplateRequest describe qué parte de una versión se congela.
type ExtractTemplateRequest struct {
	Name            string        `json:"name"`
	Title           string        `json:"title"`
	Description     string        `json:"description"`
	VersionID       string        `json:"version_id"`
	Variables       []VariableRef `json:"variables"`
	Blocks          []string      `json:"blocks"`
	ReferenceTables []string      `json:"reference_tables"`
}

// ExtractTemplate congela una plantilla desde una versión existente (ADR 0014).
//
// La selección se cierra sola: las columnas de un bloque seleccionado y las
// tablas de referencia mencionadas por las fórmulas viajan con la plantilla.
// Toda dependencia externa queda declarada como entrada; ninguna fórmula se
// redacta ni se altera.
func (s *Service) ExtractTemplate(
	ctx context.Context, request ExtractTemplateRequest,
) (domain.SubprocessTemplate, error) {
	if err := domain.ValidateTemplateName(request.Name); err != nil {
		return domain.SubprocessTemplate{}, fmt.Errorf(
			"%w: nombre de plantilla %q (minúsculas, dígitos y guiones)", err, request.Name,
		)
	}
	if strings.TrimSpace(request.Title) == "" {
		return domain.SubprocessTemplate{}, fmt.Errorf("%w: el título es obligatorio", domain.ErrInvalidKey)
	}
	definition, err := s.GetDefinition(ctx, request.VersionID)
	if err != nil {
		return domain.SubprocessTemplate{}, err
	}

	selectedBlocks := map[string]bool{}
	for _, name := range request.Blocks {
		selectedBlocks[name] = true
	}
	selected := map[VariableRef]bool{}
	for _, ref := range request.Variables {
		selected[ref] = true
	}
	// Las columnas de un bloque seleccionado forman parte de él.
	for _, variable := range definition.Variables {
		if variable.BlockName != "" && selectedBlocks[variable.BlockName] {
			selected[VariableRef{BlockName: variable.BlockName, Key: variable.Key}] = true
		}
	}

	byRef := map[VariableRef]domain.Variable{}
	for _, variable := range definition.Variables {
		byRef[VariableRef{BlockName: variable.BlockName, Key: variable.Key}] = variable
	}
	for ref := range selected {
		if _, ok := byRef[ref]; !ok {
			return domain.SubprocessTemplate{}, fmt.Errorf(
				"%w: la variable %s/%s no existe en la versión", domain.ErrNotFound, ref.BlockName, ref.Key,
			)
		}
	}
	for _, name := range request.Blocks {
		if !slices.ContainsFunc(definition.Blocks, func(b domain.Block) bool { return b.Name == name }) {
			return domain.SubprocessTemplate{}, fmt.Errorf(
				"%w: el bloque %q no existe en la versión", domain.ErrNotFound, name,
			)
		}
	}

	var variables []domain.Variable
	for _, variable := range definition.Variables {
		if selected[VariableRef{BlockName: variable.BlockName, Key: variable.Key}] {
			variables = append(variables, variable)
		}
	}
	var blocks []domain.Block
	for _, block := range definition.Blocks {
		if selectedBlocks[block.Name] {
			blocks = append(blocks, block)
		}
	}

	// Dependencias externas: lo que las fórmulas seleccionadas mencionan y no
	// viaja con la plantilla se declara como entrada requerida.
	inputs := externalInputs(definition.Variables, variables, selected)

	// Tablas: las pedidas más las que cualquier fórmula seleccionada menciona.
	wantedTables := map[string]bool{}
	for _, name := range request.ReferenceTables {
		wantedTables[name] = true
	}
	for _, table := range definition.ReferenceTables {
		if wantedTables[table.Name] {
			continue
		}
		for _, variable := range variables {
			if variable.Formula != "" && mentions(variable.Formula, table.Name) {
				wantedTables[table.Name] = true
				break
			}
		}
	}
	var tables []domain.ReferenceTable
	for _, table := range definition.ReferenceTables {
		if wantedTables[table.Name] {
			tables = append(tables, table)
			delete(wantedTables, table.Name)
		}
	}
	for name := range wantedTables {
		return domain.SubprocessTemplate{}, fmt.Errorf(
			"%w: la tabla %q no existe en la versión", domain.ErrNotFound, name,
		)
	}

	template := domain.SubprocessTemplate{
		Name:             request.Name,
		Title:            strings.TrimSpace(request.Title),
		Description:      strings.TrimSpace(request.Description),
		OriginVersionID:  definition.Version.ID,
		OriginMethodCode: definition.Method.Code,
		OriginLabel:      definition.Version.Label,
		Inputs:           inputs,
		Variables:        variables,
		Blocks:           blocks,
		ReferenceTables:  tables,
	}
	var stored domain.SubprocessTemplate
	err = s.atomic(ctx, func(ctx context.Context) error {
		var err error
		stored, err = s.templates.CreateTemplate(ctx, template)
		if err != nil {
			return err
		}
		return s.audit(ctx, "template.extract", "subprocess_template", stored.ID, map[string]any{
			"name":            stored.Name,
			"origin_version":  stored.OriginVersionID,
			"variables":       len(stored.Variables),
			"blocks":          len(stored.Blocks),
			"tables":          len(stored.ReferenceTables),
			"required_inputs": len(stored.Inputs),
		})
	})
	if err != nil {
		return domain.SubprocessTemplate{}, err
	}
	return stored, nil
}

// externalInputs localiza las variables mencionadas por la selección que no
// forman parte de ella. Reutiliza la misma regla de mención que el análisis
// de impacto: sin calificar dentro del propio bloque, `bloque__clave` fuera.
func externalInputs(
	all []domain.Variable, selectedVariables []domain.Variable, selected map[VariableRef]bool,
) []domain.TemplateInput {
	var inputs []domain.TemplateInput
	seen := map[VariableRef]bool{}
	for _, candidate := range all {
		ref := VariableRef{BlockName: candidate.BlockName, Key: candidate.Key}
		if selected[ref] || seen[ref] {
			continue
		}
		for _, variable := range selectedVariables {
			if variable.Formula == "" {
				continue
			}
			qualified := candidate.BlockName != "" &&
				mentions(variable.Formula, candidate.BlockName+"__"+candidate.Key)
			unqualified := (candidate.BlockName == variable.BlockName || candidate.BlockName == "") &&
				mentions(variable.Formula, candidate.Key)
			if qualified || unqualified {
				seen[ref] = true
				inputs = append(inputs, domain.TemplateInput{
					Key:         candidate.Key,
					BlockName:   candidate.BlockName,
					DataType:    candidate.DataType,
					Unit:        candidate.Unit,
					Description: candidate.Description,
				})
				break
			}
		}
	}
	slices.SortFunc(inputs, func(a, b domain.TemplateInput) int {
		return strings.Compare(a.BlockName+"__"+a.Key, b.BlockName+"__"+b.Key)
	})
	return inputs
}

// ListTemplates devuelve la biblioteca de plantillas de la instalación.
func (s *Service) ListTemplates(ctx context.Context) ([]domain.SubprocessTemplate, error) {
	return s.templates.ListTemplates(ctx)
}

// GetTemplate devuelve una plantilla por identificador.
func (s *Service) GetTemplate(ctx context.Context, id string) (domain.SubprocessTemplate, error) {
	return s.templates.GetTemplate(ctx, id)
}

// ApplyTemplateResult resume lo insertado al aplicar una plantilla.
type ApplyTemplateResult struct {
	CreatedVariables int `json:"created_variables"`
	CreatedBlocks    int `json:"created_blocks"`
	CreatedTables    int `json:"created_tables"`
	CreatedInputs    int `json:"created_inputs"`
	// PendingInputs son entradas de bloque que la plataforma no crea sola:
	// el metrólogo debe aportarlas antes de que la versión valide.
	PendingInputs []domain.TemplateInput `json:"pending_inputs"`
}

// ApplyTemplate inserta una plantilla en una versión borrador.
//
// Los choques de nombre se rechazan, nunca se fusionan. Todo lo insertado
// queda pendiente de aprobación y debe validarse contra el motor como
// cualquier borrador: aplicar una plantilla no valida nada.
func (s *Service) ApplyTemplate(
	ctx context.Context, versionID, templateID string,
) (ApplyTemplateResult, error) {
	if err := s.requireEditable(ctx, versionID); err != nil {
		return ApplyTemplateResult{}, err
	}
	template, err := s.templates.GetTemplate(ctx, templateID)
	if err != nil {
		return ApplyTemplateResult{}, err
	}
	target, err := s.GetDefinition(ctx, versionID)
	if err != nil {
		return ApplyTemplateResult{}, err
	}

	existingVariables := map[VariableRef]bool{}
	for _, variable := range target.Variables {
		existingVariables[VariableRef{BlockName: variable.BlockName, Key: variable.Key}] = true
	}
	existingBlocks := map[string]bool{}
	for _, block := range target.Blocks {
		existingBlocks[block.Name] = true
	}
	existingTables := map[string]bool{}
	for _, table := range target.ReferenceTables {
		existingTables[table.Name] = true
	}

	var conflicts []string
	for _, variable := range template.Variables {
		if existingVariables[VariableRef{BlockName: variable.BlockName, Key: variable.Key}] {
			conflicts = append(conflicts, "variable "+qualifiedKey(variable))
		}
	}
	for _, block := range template.Blocks {
		if existingBlocks[block.Name] {
			conflicts = append(conflicts, "bloque "+block.Name)
		}
	}
	for _, table := range template.ReferenceTables {
		if existingTables[table.Name] {
			conflicts = append(conflicts, "tabla "+table.Name)
		}
	}
	if len(conflicts) > 0 {
		slices.Sort(conflicts)
		return ApplyTemplateResult{}, fmt.Errorf(
			"%w: %s", domain.ErrTemplateConflict, strings.Join(conflicts, ", "),
		)
	}

	result := ApplyTemplateResult{PendingInputs: []domain.TemplateInput{}}
	err = s.atomic(ctx, func(ctx context.Context) error {
		for _, block := range template.Blocks {
			if _, err := s.repository.UpsertBlock(ctx, versionID, block); err != nil {
				return err
			}
			result.CreatedBlocks++
		}
		for _, variable := range template.Variables {
			// Lo aplicado siempre queda pendiente de aprobación.
			variable.PendingApproval = true
			if _, err := s.repository.UpsertVariable(ctx, versionID, variable); err != nil {
				return err
			}
			result.CreatedVariables++
		}
		for _, table := range template.ReferenceTables {
			if _, err := s.repository.UpsertReferenceTable(ctx, versionID, table); err != nil {
				return err
			}
			result.CreatedTables++
		}
		for _, input := range template.Inputs {
			ref := VariableRef{BlockName: input.BlockName, Key: input.Key}
			if existingVariables[ref] {
				continue
			}
			if input.BlockName != "" {
				// Una columna de un bloque ajeno a la plantilla no se puede
				// crear sola: el metrólogo decide cómo aportarla.
				result.PendingInputs = append(result.PendingInputs, input)
				continue
			}
			created := domain.Variable{
				Key:             input.Key,
				Role:            domain.RoleInput,
				DataType:        input.DataType,
				Unit:            input.Unit,
				Description:     input.Description,
				PendingApproval: true,
			}
			if _, err := s.repository.UpsertVariable(ctx, versionID, created); err != nil {
				return err
			}
			result.CreatedInputs++
		}
		return s.audit(ctx, "template.apply", "method_version", versionID, map[string]any{
			"template_id":       templateID,
			"template_name":     template.Name,
			"created_variables": result.CreatedVariables,
			"created_blocks":    result.CreatedBlocks,
			"created_tables":    result.CreatedTables,
			"created_inputs":    result.CreatedInputs,
			"pending_inputs":    len(result.PendingInputs),
		})
	})
	if err != nil {
		return ApplyTemplateResult{}, err
	}
	return result, nil
}
