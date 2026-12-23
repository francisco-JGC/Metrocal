// Package app expone la consulta de la bitacora append-only.
package app

import (
	"context"

	"github.com/metrocal/platform/apps/api/internal/modules/auditlog/domain"
)

// Service consulta la bitacora.
type Service struct {
	reader domain.Reader
}

// NewService construye el servicio con su puerto de lectura.
func NewService(reader domain.Reader) *Service {
	return &Service{reader: reader}
}

// List devuelve eventos: los de un recurso concreto o los mas recientes.
func (s *Service) List(
	ctx context.Context, resourceType, resourceID string, limit, offset int32,
) ([]domain.Event, error) {
	if limit <= 0 || limit > 200 {
		limit = 50
	}
	if resourceType != "" && resourceID != "" {
		return s.reader.ListByResource(ctx, resourceType, resourceID, limit, offset)
	}
	return s.reader.ListRecent(ctx, limit, offset)
}
