package postgresadapter

import (
	"context"
	"encoding/json"
	"fmt"

	"github.com/metrocal/platform/apps/api/internal/modules/methods/domain"
	"github.com/metrocal/platform/apps/api/internal/platform/postgres/db"
)

// CreateTemplate congela una plantilla extraída (ADR 0014).
func (r *Repository) CreateTemplate(
	ctx context.Context, template domain.SubprocessTemplate,
) (domain.SubprocessTemplate, error) {
	originID, err := uuid(template.OriginVersionID)
	if err != nil {
		return domain.SubprocessTemplate{}, err
	}
	// Un corte vacio se guarda como lista vacia, nunca como null: los
	// consumidores del contrato esperan listas.
	if template.Inputs == nil {
		template.Inputs = []domain.TemplateInput{}
	}
	if template.Variables == nil {
		template.Variables = []domain.Variable{}
	}
	if template.Blocks == nil {
		template.Blocks = []domain.Block{}
	}
	if template.ReferenceTables == nil {
		template.ReferenceTables = []domain.ReferenceTable{}
	}
	inputs, err := json.Marshal(template.Inputs)
	if err != nil {
		return domain.SubprocessTemplate{}, fmt.Errorf("entradas inválidas: %w", err)
	}
	variables, err := json.Marshal(template.Variables)
	if err != nil {
		return domain.SubprocessTemplate{}, fmt.Errorf("variables inválidas: %w", err)
	}
	blocks, err := json.Marshal(template.Blocks)
	if err != nil {
		return domain.SubprocessTemplate{}, fmt.Errorf("bloques inválidos: %w", err)
	}
	tables, err := json.Marshal(template.ReferenceTables)
	if err != nil {
		return domain.SubprocessTemplate{}, fmt.Errorf("tablas inválidas: %w", err)
	}
	row, err := r.q(ctx).CreateSubprocessTemplate(ctx, db.CreateSubprocessTemplateParams{
		Name:             template.Name,
		Title:            template.Title,
		Description:      template.Description,
		OriginVersionID:  originID,
		OriginMethodCode: template.OriginMethodCode,
		OriginLabel:      template.OriginLabel,
		Inputs:           inputs,
		Variables:        variables,
		Blocks:           blocks,
		ReferenceTables:  tables,
	})
	if err != nil {
		return domain.SubprocessTemplate{}, translate(err)
	}
	return toTemplate(row), nil
}

// ListTemplates devuelve la biblioteca de la instalación, la más reciente antes.
func (r *Repository) ListTemplates(ctx context.Context) ([]domain.SubprocessTemplate, error) {
	rows, err := r.q(ctx).ListSubprocessTemplates(ctx)
	if err != nil {
		return nil, translate(err)
	}
	templates := make([]domain.SubprocessTemplate, 0, len(rows))
	for _, row := range rows {
		templates = append(templates, toTemplate(row))
	}
	return templates, nil
}

// GetTemplate devuelve una plantilla por identificador.
func (r *Repository) GetTemplate(ctx context.Context, id string) (domain.SubprocessTemplate, error) {
	templateID, err := uuid(id)
	if err != nil {
		return domain.SubprocessTemplate{}, domain.ErrNotFound
	}
	row, err := r.q(ctx).GetSubprocessTemplate(ctx, templateID)
	if err != nil {
		return domain.SubprocessTemplate{}, translate(err)
	}
	return toTemplate(row), nil
}

func toTemplate(row db.MetrocalSubprocessTemplate) domain.SubprocessTemplate {
	template := domain.SubprocessTemplate{
		ID:               uuidString(row.ID),
		Name:             row.Name,
		Title:            row.Title,
		Description:      row.Description,
		OriginVersionID:  uuidString(row.OriginVersionID),
		OriginMethodCode: row.OriginMethodCode,
		OriginLabel:      row.OriginLabel,
		Inputs:           []domain.TemplateInput{},
		Variables:        []domain.Variable{},
		Blocks:           []domain.Block{},
		ReferenceTables:  []domain.ReferenceTable{},
		CreatedAt:        timestamp(row.CreatedAt),
	}
	unmarshalList(row.Inputs, &template.Inputs)
	unmarshalList(row.Variables, &template.Variables)
	unmarshalList(row.Blocks, &template.Blocks)
	unmarshalList(row.ReferenceTables, &template.ReferenceTables)
	return template
}

// unmarshalList rellena la lista solo con un JSON real: un `null` almacenado
// no debe anular el valor vacio ya inicializado.
func unmarshalList[T any](raw []byte, target *[]T) {
	if len(raw) == 0 || string(raw) == "null" {
		return
	}
	_ = json.Unmarshal(raw, target)
}
