// Package app contiene los casos de uso del catálogo de clientes.
package app

import (
	"context"
	"fmt"

	"github.com/metrocal/platform/apps/api/internal/modules/clients/domain"
)

// Service orquesta el catálogo de clientes.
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

func (s *Service) audit(
	ctx context.Context, action, id string, payload map[string]any,
) error {
	if err := s.auditor.Record(ctx, action, "client", id, payload); err != nil {
		return fmt.Errorf("la acción no se completó porque no pudo auditarse: %w", err)
	}
	return nil
}

// Create da de alta un cliente.
func (s *Service) Create(ctx context.Context, client domain.Client) (domain.Client, error) {
	if err := client.Validate(); err != nil {
		return domain.Client{}, err
	}
	var created domain.Client
	err := s.tx.InTransaction(ctx, func(ctx context.Context) error {
		var err error
		created, err = s.repository.Create(ctx, client)
		if err != nil {
			return err
		}
		return s.audit(ctx, "client.create", created.ID, map[string]any{
			"company_name": created.CompanyName,
		})
	})
	if err != nil {
		return domain.Client{}, err
	}
	return created, nil
}

// Update modifica los datos de un cliente, dejando el antes y el después.
func (s *Service) Update(ctx context.Context, client domain.Client) (domain.Client, error) {
	if err := client.Validate(); err != nil {
		return domain.Client{}, err
	}
	before, err := s.repository.Get(ctx, client.ID)
	if err != nil {
		return domain.Client{}, err
	}
	var updated domain.Client
	err = s.tx.InTransaction(ctx, func(ctx context.Context) error {
		var err error
		updated, err = s.repository.Update(ctx, client)
		if err != nil {
			return err
		}
		return s.audit(ctx, "client.update", updated.ID, map[string]any{
			"before": map[string]any{"company_name": before.CompanyName, "address": before.Address},
			"after":  map[string]any{"company_name": updated.CompanyName, "address": updated.Address},
		})
	})
	if err != nil {
		return domain.Client{}, err
	}
	return updated, nil
}

// SetStatus habilita o inhabilita un cliente (jamás se borra: trazabilidad).
func (s *Service) SetStatus(ctx context.Context, id string, active bool) (domain.Client, error) {
	var updated domain.Client
	err := s.tx.InTransaction(ctx, func(ctx context.Context) error {
		var err error
		updated, err = s.repository.SetStatus(ctx, id, active)
		if err != nil {
			return err
		}
		return s.audit(ctx, "client.set_status", id, map[string]any{
			"company_name": updated.CompanyName, "active": active,
		})
	})
	if err != nil {
		return domain.Client{}, err
	}
	return updated, nil
}

// Get devuelve un cliente.
func (s *Service) Get(ctx context.Context, id string) (domain.Client, error) {
	return s.repository.Get(ctx, id)
}

// List devuelve el catálogo completo, ordenado por empresa.
func (s *Service) List(ctx context.Context) ([]domain.Client, error) {
	return s.repository.List(ctx)
}
