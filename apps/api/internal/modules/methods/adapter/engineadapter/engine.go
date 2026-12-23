// Package engineadapter traduce la configuración persistida al contrato del
// motor de cálculo.
//
// Es el único punto que conoce ambos formatos. El dominio no sabe que al otro
// lado hay un servicio en Rust, y el motor no sabe que existe PostgreSQL.
package engineadapter

import (
	"context"
	"encoding/json"
	"fmt"
	"time"

	"github.com/metrocal/platform/apps/api/internal/modules/methods/domain"
	"github.com/metrocal/platform/apps/api/internal/platform/engine"
)

// Adapter implementa domain.Engine sobre el cliente HTTP interno.
type Adapter struct {
	client *engine.Client
}

// NewAdapter construye el adaptador.
func NewAdapter(client *engine.Client) *Adapter {
	return &Adapter{client: client}
}

// methodPayload es la definición tal como la espera el motor.
type methodPayload struct {
	MethodCode      string            `json:"method_code"`
	VersionID       string            `json:"version_id"`
	Policy          map[string]any    `json:"policy,omitempty"`
	Variables       []variablePayload `json:"variables"`
	ReferenceTables []tablePayload    `json:"reference_tables"`
	Blocks          []blockPayload    `json:"blocks"`
}

type blockPayload struct {
	Name        string            `json:"name"`
	Columns     []variablePayload `json:"columns"`
	MinRows     int32             `json:"min_rows"`
	MaxRows     *int32            `json:"max_rows,omitempty"`
	Description *string           `json:"description,omitempty"`
}

type variablePayload struct {
	Name            string              `json:"name"`
	Role            string              `json:"role"`
	DataType        string              `json:"data_type"`
	Unit            *string             `json:"unit,omitempty"`
	Formula         *string             `json:"formula,omitempty"`
	ConstantValue   *domain.EngineValue `json:"constant_value,omitempty"`
	Required        bool                `json:"required"`
	PendingApproval bool                `json:"pending_approval"`
	TechnicalID     *string             `json:"technical_id,omitempty"`
	Provenance      *provenancePayload  `json:"provenance,omitempty"`
	Description     *string             `json:"description,omitempty"`
}

type provenancePayload struct {
	Sheet string  `json:"sheet"`
	Cell  string  `json:"cell"`
	Note  *string `json:"note,omitempty"`
}

type tablePayload struct {
	Name       string                 `json:"name"`
	VersionID  string                 `json:"version_id"`
	Columns    []tableColumnPayload   `json:"columns"`
	Rows       [][]domain.EngineValue `json:"rows"`
	Provenance *string                `json:"provenance,omitempty"`
}

type tableColumnPayload struct {
	Name        string  `json:"name"`
	Unit        *string `json:"unit,omitempty"`
	Description *string `json:"description,omitempty"`
}

func optional(value string) *string {
	if value == "" {
		return nil
	}
	return &value
}

// asEngineValue etiqueta un valor suelto con el tipo que el motor entiende.
//
// Un valor ausente se representa como `missing`, **nunca** como cero: el
// motor distingue los dos de forma estricta.
func asEngineValue(value any) domain.EngineValue {
	switch typed := value.(type) {
	case nil:
		return domain.EngineValue{Kind: "missing"}
	case bool:
		return domain.EngineValue{Kind: "boolean", Value: typed}
	case float64:
		return domain.EngineValue{Kind: "number", Value: typed}
	case int:
		return domain.EngineValue{Kind: "number", Value: float64(typed)}
	case json.Number:
		if number, err := typed.Float64(); err == nil {
			return domain.EngineValue{Kind: "number", Value: number}
		}
		return domain.EngineValue{Kind: "text", Value: typed.String()}
	case string:
		return domain.EngineValue{Kind: "text", Value: typed}
	case []any:
		items := make([]domain.EngineValue, 0, len(typed))
		for _, item := range typed {
			items = append(items, asEngineValue(item))
		}
		return domain.EngineValue{Kind: "array", Value: items}
	case map[string]any:
		// Ya viene etiquetado desde el cliente.
		if kind, ok := typed["kind"].(string); ok {
			return domain.EngineValue{Kind: kind, Value: typed["value"]}
		}
		return domain.EngineValue{Kind: "missing"}
	default:
		return domain.EngineValue{Kind: "text", Value: fmt.Sprint(typed)}
	}
}

// buildVariable traduce una variable del dominio al contrato del motor.
func buildVariable(variable domain.Variable) variablePayload {
	payload := variablePayload{
		Name:            variable.Key,
		Role:            string(variable.Role),
		DataType:        string(variable.DataType),
		Unit:            optional(variable.Unit),
		Formula:         optional(variable.Formula),
		Required:        variable.Required,
		PendingApproval: variable.PendingApproval,
		TechnicalID:     optional(variable.TechnicalID),
		Description:     optional(variable.Description),
	}
	if variable.ConstantValue != nil {
		value := asEngineValue(variable.ConstantValue)
		payload.ConstantValue = &value
	}
	if variable.Provenance != nil {
		payload.Provenance = &provenancePayload{
			Sheet: variable.Provenance.Sheet,
			Cell:  variable.Provenance.Cell,
			Note:  optional(variable.Provenance.Note),
		}
	}
	return payload
}

// buildMethod traduce la definición del dominio al contrato del motor.
//
// Las variables con bloque se agrupan como columnas de su bloque: para el
// motor no son escalares, son columnas que se ejecutan una vez por fila.
func buildMethod(definition domain.Definition) methodPayload {
	byBlock := map[string][]variablePayload{}
	variables := make([]variablePayload, 0, len(definition.Variables))
	for _, variable := range definition.Variables {
		if variable.BlockName != "" {
			byBlock[variable.BlockName] = append(byBlock[variable.BlockName], buildVariable(variable))
			continue
		}
		variables = append(variables, buildVariable(variable))
	}

	blocks := make([]blockPayload, 0, len(definition.Blocks))
	for _, block := range definition.Blocks {
		blocks = append(blocks, blockPayload{
			Name:        block.Name,
			Columns:     byBlock[block.Name],
			MinRows:     block.MinRows,
			MaxRows:     block.MaxRows,
			Description: optional(block.Description),
		})
	}
	tables := make([]tablePayload, 0, len(definition.ReferenceTables))
	for _, table := range definition.ReferenceTables {
		columns := make([]tableColumnPayload, 0, len(table.Columns))
		for _, column := range table.Columns {
			name, _ := column["name"].(string)
			unit, _ := column["unit"].(string)
			description, _ := column["description"].(string)
			columns = append(columns, tableColumnPayload{
				Name:        name,
				Unit:        optional(unit),
				Description: optional(description),
			})
		}
		rows := make([][]domain.EngineValue, 0, len(table.Rows))
		for _, row := range table.Rows {
			values := make([]domain.EngineValue, 0, len(row))
			for _, cell := range row {
				values = append(values, asEngineValue(cell))
			}
			rows = append(rows, values)
		}
		version := table.TableVersion
		if version == "" {
			version = "v1"
		}
		tables = append(tables, tablePayload{
			Name:       table.Name,
			VersionID:  version,
			Columns:    columns,
			Rows:       rows,
			Provenance: optional(table.Provenance),
		})
	}

	return methodPayload{
		MethodCode:      definition.Method.Code,
		VersionID:       definition.Version.Label,
		Policy:          definition.Version.NumericPolicy,
		Variables:       variables,
		ReferenceTables: tables,
		Blocks:          blocks,
	}
}

// Validate pide al motor que compile la definición sin ejecutarla.
func (a *Adapter) Validate(ctx context.Context, definition domain.Definition) (map[string]any, error) {
	raw, err := a.client.ValidateMethod(ctx, map[string]any{"method": buildMethod(definition)})
	if err != nil {
		var remote *engine.RemoteError
		if errorsAs(err, &remote) && remote.StatusCode >= 400 && remote.StatusCode < 500 {
			// El motor rechazó la definición: el detalle ES el resultado de
			// la validación, no un fallo de transporte. Ocultarlo con un 500
			// dejaría al editor sin saber qué corregir.
			detail := map[string]any{}
			if json.Unmarshal(remote.Body, &detail) != nil {
				detail["raw"] = string(remote.Body)
			}
			detail["valid"] = false
			return detail, nil
		}
		return nil, err
	}
	var response map[string]any
	if err := json.Unmarshal(raw, &response); err != nil {
		return nil, fmt.Errorf("respuesta de validación ilegible: %w", err)
	}
	return response, nil
}

// Evaluate ejecuta el método y devuelve el resultado ya normalizado.
//
// Un error de cálculo **no** es un fallo de transporte: se devuelve como
// resultado con estado, para poder persistirlo y auditarlo.
func (a *Adapter) Evaluate(
	ctx context.Context,
	definition domain.Definition,
	inputs map[string]domain.EngineValue,
	correlationID string,
) (domain.EvaluationResult, error) {
	request := map[string]any{
		"method":         buildMethod(definition),
		"inputs":         inputs,
		"correlation_id": optional(correlationID),
	}

	started := time.Now()
	raw, err := a.client.Evaluate(ctx, request)
	elapsed := int32(time.Since(started).Milliseconds())

	if err != nil {
		var remote *engine.RemoteError
		if !errorsAs(err, &remote) {
			return domain.EvaluationResult{}, err
		}
		// El motor rechazó la definición o el cálculo: es información, no
		// una caída. Se persiste tal cual para la auditoría.
		detail := map[string]any{}
		_ = json.Unmarshal(remote.Body, &detail)
		status := "calculation_error"
		if title, _ := detail["title"].(string); title == "definicion_invalida" {
			status = "definition_error"
		}
		return domain.EvaluationResult{
			Status:      status,
			ErrorDetail: detail,
			DurationMS:  elapsed,
		}, nil
	}

	var response struct {
		Results      map[string]domain.EngineValue `json:"results"`
		Intermediate map[string]domain.EngineValue `json:"intermediate_values"`
		Warnings     []map[string]any              `json:"warnings"`
		Provisional  []string                      `json:"provisional"`
		Trace        map[string]any                `json:"trace"`
		Versions     map[string]string             `json:"versions"`
	}
	if err := json.Unmarshal(raw, &response); err != nil {
		return domain.EvaluationResult{}, fmt.Errorf("respuesta del motor ilegible: %w", err)
	}

	return domain.EvaluationResult{
		Status:       "ok",
		Results:      response.Results,
		Intermediate: response.Intermediate,
		Warnings:     response.Warnings,
		Provisional:  response.Provisional,
		Trace:        response.Trace,
		Versions:     response.Versions,
		DurationMS:   elapsed,
	}, nil
}

// errorsAs evita importar `errors` solo para una comprobación.
func errorsAs(err error, target **engine.RemoteError) bool {
	for err != nil {
		if remote, ok := err.(*engine.RemoteError); ok {
			*target = remote
			return true
		}
		unwrapper, ok := err.(interface{ Unwrap() error })
		if !ok {
			return false
		}
		err = unwrapper.Unwrap()
	}
	return false
}

// FunctionCatalog devuelve el catálogo de funciones autorizadas del motor.
func (a *Adapter) FunctionCatalog(ctx context.Context) ([]map[string]any, error) {
	functions, err := a.client.FunctionCatalog(ctx)
	if err != nil {
		return nil, err
	}
	catalog := make([]map[string]any, 0, len(functions))
	for _, function := range functions {
		entry := map[string]any{
			"name":        function.Name,
			"min_args":    function.MinArgs,
			"description": function.Description,
		}
		if function.MaxArgs != nil {
			entry["max_args"] = *function.MaxArgs
		}
		catalog = append(catalog, entry)
	}
	return catalog, nil
}

var _ domain.Engine = (*Adapter)(nil)
