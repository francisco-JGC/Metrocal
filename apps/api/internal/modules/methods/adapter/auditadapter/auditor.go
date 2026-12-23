// Package auditadapter conecta el puerto de auditoria del dominio con la
// bitacora append-only de la plataforma.
package auditadapter

import (
	"context"

	"github.com/metrocal/platform/apps/api/internal/modules/methods/domain"
	"github.com/metrocal/platform/apps/api/internal/platform/audit"
)

// Auditor implementa el puerto del dominio sobre el grabador encadenado.
type Auditor struct {
	recorder *audit.Recorder
}

// NewAuditor construye el adaptador.
func NewAuditor(recorder *audit.Recorder) *Auditor {
	return &Auditor{recorder: recorder}
}

// Record registra la entrada en la bitacora.
func (a *Auditor) Record(ctx context.Context, entry domain.AuditEntry) error {
	return a.recorder.Record(ctx, audit.Event{
		Action:       entry.Action,
		ResourceType: entry.ResourceType,
		ResourceID:   entry.ResourceID,
		Payload:      entry.Payload,
	})
}
