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

	raw, err := json.Marshal(event.Payload)
	if err != nil {
		return fmt.Errorf("carga de auditoria no serializable: %w", err)
	}
	// Forma canonica (claves ordenadas en todos los niveles): los structs
	// anidados serializan en orden de campos, pero jsonb y la verificacion
	// trabajan con mapas ordenados. Escribir ya canonicalizado hace la
	// verificacion reproducible.
	payload, err := canonicalJSON(raw)
	if err != nil {
		return fmt.Errorf("carga de auditoria no canonicalizable: %w", err)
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

// VerificationReport resume la comprobacion de la cadena.
type VerificationReport struct {
	Events       int64  `json:"events"`
	Intact       bool   `json:"intact"`
	FirstBreakID *int64 `json:"first_break_id,omitempty"`
	BrokenLinks  int64  `json:"broken_links"`
	BadHashes    int64  `json:"bad_hashes"`
	Note         string `json:"note"`
}

// Verify recorre la bitacora completa recomputando cada hash y comprobando
// cada enlace con el evento anterior. Es una operacion de solo lectura.
func (r *Recorder) Verify(ctx context.Context) (VerificationReport, error) {
	rows, err := postgres.Querier(ctx, r.pool).ListAllAuditEvents(ctx)
	if err != nil {
		return VerificationReport{}, fmt.Errorf("lectura de la bitacora: %w", err)
	}
	report := VerificationReport{Events: int64(len(rows)), Intact: true}
	var previous []byte
	for _, row := range rows {
		if !bytesEqual(row.PreviousHash, previous) {
			report.BrokenLinks++
			if report.FirstBreakID == nil {
				id := row.ID
				report.FirstBreakID = &id
			}
		}
		digest := sha256.New()
		digest.Write(row.PreviousHash)
		digest.Write([]byte(row.ActorLabel))
		digest.Write([]byte(row.Action))
		digest.Write([]byte(row.ResourceType))
		digest.Write([]byte(row.ResourceID))
		digest.Write([]byte(row.CorrelationID))
		// jsonb normaliza el texto (espacios, orden): la verificacion
		// recanonicaliza con el MISMO json.Marshal de Go usado al escribir
		// (claves ordenadas, compacto).
		canonical, err := canonicalJSON(row.Payload)
		if err != nil {
			report.BadHashes++
			if report.FirstBreakID == nil {
				id := row.ID
				report.FirstBreakID = &id
			}
			previous = row.EntryHash
			continue
		}
		digest.Write(canonical)
		if !bytesEqual(digest.Sum(nil), row.EntryHash) {
			report.BadHashes++
			if report.FirstBreakID == nil {
				id := row.ID
				report.FirstBreakID = &id
			}
		}
		previous = row.EntryHash
	}
	report.Intact = report.BrokenLinks == 0 && report.BadHashes == 0
	if report.Intact {
		report.Note = "cadena integra: cada evento enlaza y su hash recomputado coincide"
	} else {
		report.Note = "cadena con roturas: investigar desde first_break_id (los " +
			"entornos de desarrollo conservan eventos anteriores a los arreglos de la fase 4)"
	}
	return report, nil
}

// canonicalJSON reproduce la forma exacta que produjo json.Marshal al
// escribir el evento: objeto con claves ordenadas y sin espacios.
func canonicalJSON(payload []byte) ([]byte, error) {
	var decoded any
	if err := json.Unmarshal(payload, &decoded); err != nil {
		return nil, err
	}
	return json.Marshal(decoded)
}

func bytesEqual(a, b []byte) bool {
	if len(a) != len(b) {
		return false
	}
	for i := range a {
		if a[i] != b[i] {
			return false
		}
	}
	return true
}
