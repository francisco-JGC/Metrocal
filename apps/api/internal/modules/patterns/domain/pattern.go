// Package domain define el catálogo de patrones por método: los equipos
// patrón (masas, termohigrómetros…) que alimentan los selects de la captura
// y la tabla de patrones del certificado. Los valores metrológicos de cada
// patrón NO viven aquí: están en las tablas de referencia del método.
package domain

import (
	"context"
	"errors"
	"strings"
	"time"
)

// Pattern es un patrón del catálogo de un método.
type Pattern struct {
	ID              string    `json:"id"`
	MethodCode      string    `json:"method_code"`
	Equipment       string    `json:"equipment"`
	Code            string    `json:"code"`
	Brand           string    `json:"brand"`
	Traceability    string    `json:"traceability"`
	Certificate     string    `json:"certificate"`
	UsageType       string    `json:"usage_type"`
	NextCalibration string    `json:"next_calibration"`
	Active          bool      `json:"active"`
	CreatedAt       time.Time `json:"created_at"`
	UpdatedAt       time.Time `json:"updated_at"`
}

// Errores del dominio de patrones.
var (
	ErrNotFound  = errors.New("el patrón no existe")
	ErrInvalid   = errors.New("datos de patrón no admisibles")
	ErrDuplicate = errors.New("ya existe un patrón con ese código en el método")
)

// Validate comprueba los campos mínimos de un patrón.
func (p Pattern) Validate() error {
	if strings.TrimSpace(p.MethodCode) == "" || strings.TrimSpace(p.Code) == "" {
		return ErrInvalid
	}
	if p.NextCalibration != "" {
		if _, err := time.Parse("2006-01-02", p.NextCalibration); err != nil {
			return ErrInvalid
		}
	}
	return nil
}

// Repository es el puerto de persistencia del catálogo.
type Repository interface {
	Create(ctx context.Context, pattern Pattern) (Pattern, error)
	Update(ctx context.Context, pattern Pattern) (Pattern, error)
	SetStatus(ctx context.Context, id string, active bool) (Pattern, error)
	Get(ctx context.Context, id string) (Pattern, error)
	ListByMethod(ctx context.Context, methodCode string) ([]Pattern, error)
}

// Auditor registra las acciones sobre el catálogo en la bitácora.
type Auditor interface {
	Record(ctx context.Context, action, resourceType, resourceID string, payload map[string]any) error
}

// TransactionRunner ejecuta mutación y auditoría atómicamente.
type TransactionRunner interface {
	InTransaction(ctx context.Context, fn func(ctx context.Context) error) error
}
