package domain

import (
	"context"
	"regexp"
	"time"
)

// TemplateInput es una dependencia externa de una plantilla: una variable que
// las fórmulas extraídas mencionan pero que no viaja con la plantilla. Al
// aplicar, debe existir en la versión de destino o crearse como entrada.
type TemplateInput struct {
	Key         string   `json:"key"`
	BlockName   string   `json:"block_name,omitempty"`
	DataType    DataType `json:"data_type"`
	Unit        string   `json:"unit,omitempty"`
	Description string   `json:"description,omitempty"`
}

// SubprocessTemplate es una instantánea extraída de una versión de método
// (ADR 0014). Las fórmulas son textuales y provienen íntegras del origen: la
// plataforma nunca redacta reglas metrológicas.
type SubprocessTemplate struct {
	ID               string           `json:"id"`
	Name             string           `json:"name"`
	Title            string           `json:"title"`
	Description      string           `json:"description,omitempty"`
	OriginVersionID  string           `json:"origin_version_id"`
	OriginMethodCode string           `json:"origin_method_code"`
	OriginLabel      string           `json:"origin_label"`
	Inputs           []TemplateInput  `json:"inputs"`
	Variables        []Variable       `json:"variables"`
	Blocks           []Block          `json:"blocks"`
	ReferenceTables  []ReferenceTable `json:"reference_tables"`
	CreatedAt        time.Time        `json:"created_at"`
}

// templateNamePattern replica la restricción de la base de datos.
var templateNamePattern = regexp.MustCompile(`^[a-z0-9][a-z0-9-]{1,63}$`)

// ValidateTemplateName comprueba el identificador de una plantilla.
func ValidateTemplateName(name string) error {
	if !templateNamePattern.MatchString(name) {
		return ErrInvalidKey
	}
	return nil
}

// TemplateRepository es el puerto de persistencia de plantillas.
type TemplateRepository interface {
	CreateTemplate(ctx context.Context, template SubprocessTemplate) (SubprocessTemplate, error)
	ListTemplates(ctx context.Context) ([]SubprocessTemplate, error)
	GetTemplate(ctx context.Context, id string) (SubprocessTemplate, error)
}
