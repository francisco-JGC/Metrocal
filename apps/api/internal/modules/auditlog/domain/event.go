// Package domain define la lectura de la bitacora de auditoria.
package domain

import (
	"context"
	"time"
)

// Event es un evento ya registrado, tal como se muestra al auditor.
type Event struct {
	ID            int64          `json:"id"`
	OccurredAt    time.Time      `json:"occurred_at"`
	ActorID       string         `json:"actor_id,omitempty"`
	ActorLabel    string         `json:"actor_label"`
	Action        string         `json:"action"`
	ResourceType  string         `json:"resource_type"`
	ResourceID    string         `json:"resource_id"`
	CorrelationID string         `json:"correlation_id,omitempty"`
	Payload       map[string]any `json:"payload"`
}

// Reader es el puerto de consulta de la bitacora.
type Reader interface {
	ListByResource(ctx context.Context, resourceType, resourceID string, limit, offset int32) ([]Event, error)
	ListRecent(ctx context.Context, limit, offset int32) ([]Event, error)
}
