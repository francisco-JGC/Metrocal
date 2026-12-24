// Package app contiene los casos de uso del catálogo de patrones por método.
package app

import (
	"context"
	"fmt"

	"github.com/metrocal/platform/apps/api/internal/modules/patterns/domain"
)

// Service orquesta el catálogo de patrones.
type Service struct {
	repository domain.Repository
	auditor    domain.Auditor
	tx         domain.TransactionRunner
}

// NewService construye el caso de uso con sus puertos.
func NewService(
	repository domain.Repository, auditor domain.Auditor, tx domain.TransactionRunner,
) *Service {
	return &Service{repository: repository, auditor: auditor, tx: tx}
}

func (s *Service) audit(ctx context.Context, action, id string, payload map[string]any) error {
	if err := s.auditor.Record(ctx, action, "method_pattern", id, payload); err != nil {
		return fmt.Errorf("la acción no se completó porque no pudo auditarse: %w", err)
	}
	return nil
}

// Create da de alta un patrón en el catálogo de un método.
func (s *Service) Create(ctx context.Context, pattern domain.Pattern) (domain.Pattern, error) {
	if err := pattern.Validate(); err != nil {
		return domain.Pattern{}, err
	}
	var created domain.Pattern
	err := s.tx.InTransaction(ctx, func(ctx context.Context) error {
		var err error
		created, err = s.repository.Create(ctx, pattern)
		if err != nil {
			return err
		}
		return s.audit(ctx, "pattern.create", created.ID, map[string]any{
			"method_code": created.MethodCode, "code": created.Code,
		})
	})
	if err != nil {
		return domain.Pattern{}, err
	}
	return created, nil
}

// Update modifica un patrón, dejando el antes y el después en la bitácora.
func (s *Service) Update(ctx context.Context, pattern domain.Pattern) (domain.Pattern, error) {
	before, err := s.repository.Get(ctx, pattern.ID)
	if err != nil {
		return domain.Pattern{}, err
	}
	// El patrón pertenece a su catálogo: el método no se reasigna al editar.
	pattern.MethodCode = before.MethodCode
	if err := pattern.Validate(); err != nil {
		return domain.Pattern{}, err
	}
	var updated domain.Pattern
	err = s.tx.InTransaction(ctx, func(ctx context.Context) error {
		var err error
		updated, err = s.repository.Update(ctx, pattern)
		if err != nil {
			return err
		}
		return s.audit(ctx, "pattern.update", updated.ID, map[string]any{
			"before": map[string]any{
				"code": before.Code, "traceability": before.Traceability,
				"next_calibration": before.NextCalibration,
			},
			"after": map[string]any{
				"code": updated.Code, "traceability": updated.Traceability,
				"next_calibration": updated.NextCalibration,
			},
		})
	})
	if err != nil {
		return domain.Pattern{}, err
	}
	return updated, nil
}

// SetStatus habilita o inhabilita un patrón (jamás se borra: trazabilidad).
func (s *Service) SetStatus(ctx context.Context, id string, active bool) (domain.Pattern, error) {
	var updated domain.Pattern
	err := s.tx.InTransaction(ctx, func(ctx context.Context) error {
		var err error
		updated, err = s.repository.SetStatus(ctx, id, active)
		if err != nil {
			return err
		}
		return s.audit(ctx, "pattern.set_status", id, map[string]any{
			"code": updated.Code, "active": active,
		})
	})
	if err != nil {
		return domain.Pattern{}, err
	}
	return updated, nil
}

// ListByMethod devuelve el catálogo completo de un método (activos e
// inactivos: la configuración necesita ver ambos).
func (s *Service) ListByMethod(ctx context.Context, methodCode string) ([]domain.Pattern, error) {
	return s.repository.ListByMethod(ctx, methodCode)
}
