// Package postgresadapter lee la bitacora append-only desde PostgreSQL.
package postgresadapter

import (
	"context"
	"encoding/json"
	"fmt"

	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/metrocal/platform/apps/api/internal/modules/auditlog/domain"
	db "github.com/metrocal/platform/apps/api/internal/platform/postgres/db"
)

// Reader implementa el puerto de consulta.
type Reader struct {
	queries *db.Queries
}

// NewReader construye el lector sobre el pool compartido.
func NewReader(pool *pgxpool.Pool) *Reader {
	return &Reader{queries: db.New(pool)}
}

// ListByResource devuelve el historial de un recurso.
func (r *Reader) ListByResource(
	ctx context.Context, resourceType, resourceID string, limit, offset int32,
) ([]domain.Event, error) {
	rows, err := r.queries.ListAuditEventsByResource(ctx, db.ListAuditEventsByResourceParams{
		ResourceType: resourceType,
		ResourceID:   resourceID,
		PageSize:     limit,
		PageOffset:   offset,
	})
	if err != nil {
		return nil, fmt.Errorf("lectura de auditoria: %w", err)
	}
	events := make([]domain.Event, 0, len(rows))
	for _, row := range rows {
		events = append(events, toEvent(row))
	}
	return events, nil
}

// ListRecent devuelve los ultimos eventos de toda la plataforma.
func (r *Reader) ListRecent(ctx context.Context, limit, offset int32) ([]domain.Event, error) {
	rows, err := r.queries.ListRecentAuditEvents(ctx, db.ListRecentAuditEventsParams{
		PageSize:   limit,
		PageOffset: offset,
	})
	if err != nil {
		return nil, fmt.Errorf("lectura de auditoria: %w", err)
	}
	events := make([]domain.Event, 0, len(rows))
	for _, row := range rows {
		events = append(events, toEvent(row))
	}
	return events, nil
}

func toEvent(row db.MetrocalAuditEvent) domain.Event {
	event := domain.Event{
		ID:           row.ID,
		OccurredAt:   row.OccurredAt.Time,
		ActorLabel:   row.ActorLabel,
		Action:       row.Action,
		ResourceType: row.ResourceType,
		ResourceID:   row.ResourceID,
	}
	if row.CorrelationID != nil {
		event.CorrelationID = *row.CorrelationID
	}
	if row.ActorID.Valid {
		if value, err := row.ActorID.Value(); err == nil {
			if text, ok := value.(string); ok {
				event.ActorID = text
			}
		}
	}
	_ = json.Unmarshal(row.Payload, &event.Payload)
	return event
}
