// Package audit escribe la bitacora append-only de acciones de usuario.
//
// Cada evento queda encadenado por hash al anterior (sha256 del hash previo
// mas el contenido canonico del evento), de modo que cualquier alteracion
// posterior rompe la cadena. La base ademas rechaza UPDATE y DELETE.
package audit

import (
	"context"
	"crypto/sha256"
	"encoding/json"
	"fmt"
	"sync"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/metrocal/platform/apps/api/internal/platform/httpx"
	"github.com/metrocal/platform/apps/api/internal/platform/identity"
	"github.com/metrocal/platform/apps/api/internal/platform/postgres"
	db "github.com/metrocal/platform/apps/api/internal/platform/postgres/db"
)

// Event es una accion auditable ya resuelta.
type Event struct {
	// Action en forma `recurso.verbo`, por ejemplo `variable.update`.
	Action       string
	ResourceType string
	ResourceID   string
	// Payload estructurado: versiones anterior y nueva, cambios. Sin secretos.
	Payload map[string]any
}

// Recorder persiste eventos con encadenamiento por hash.
type Recorder struct {
	pool *pgxpool.Pool
	// El encadenamiento exige serializar las escrituras del proceso; entre
	// procesos el ultimo hash se relee de la base en cada insercion.
	mutex sync.Mutex
}

// NewRecorder construye el grabador sobre el pool compartido.
func NewRecorder(pool *pgxpool.Pool) *Recorder {
	return &Recorder{pool: pool}
}

// Record escribe el evento tomando la identidad REAL del contexto de la
// sesion autenticada; jamas de un dato enviado por el cliente.
func (r *Recorder) Record(ctx context.Context, event Event) error {
	principal, authenticated := identity.FromContext(ctx)
	actorLabel := "sistema"
	var actorID pgtype.UUID
	if authenticated {
		actorLabel = fmt.Sprintf("%s (%s)", principal.Label, principal.Role)
		_ = actorID.Scan(principal.ID)
	}

	payload, err := json.Marshal(event.Payload)
	if err != nil {
		return fmt.Errorf("carga de auditoria no serializable: %w", err)
	}

	r.mutex.Lock()
	defer r.mutex.Unlock()

	// El encadenamiento exige serializar tambien ENTRE transacciones: dos
	// transacciones concurrentes leerian el mismo ultimo hash y bifurcarian
	// la cadena. El advisory lock transaccional se mantiene hasta el commit.
	querier := postgres.Querier(ctx, r.pool)
	if err := querier.AcquireAuditChainLock(ctx); err != nil {
		return fmt.Errorf("no fue posible serializar la cadena de auditoria: %w", err)
	}

	previous, err := querier.GetLastAuditHash(ctx)
	if err != nil && err != pgx.ErrNoRows {
		return fmt.Errorf("no fue posible leer la cadena de auditoria: %w", err)
	}

	correlation := httpx.CorrelationID(ctx)
	digest := sha256.New()
	digest.Write(previous)
	digest.Write([]byte(actorLabel))
	digest.Write([]byte(event.Action))
	digest.Write([]byte(event.ResourceType))
	digest.Write([]byte(event.ResourceID))
	digest.Write([]byte(correlation))
	digest.Write(payload)

	_, err = querier.InsertAuditEvent(ctx, db.InsertAuditEventParams{
		ActorID:       actorID,
		ActorLabel:    actorLabel,
		Action:        event.Action,
		ResourceType:  event.ResourceType,
		ResourceID:    event.ResourceID,
		CorrelationID: optionalText(correlation),
		Payload:       payload,
		PreviousHash:  previous,
		EntryHash:     digest.Sum(nil),
	})
	if err != nil {
		return fmt.Errorf("no fue posible registrar el evento de auditoria: %w", err)
	}
	return nil
}

func optionalText(value string) *string {
	if value == "" {
		return nil
	}
	return &value
}
