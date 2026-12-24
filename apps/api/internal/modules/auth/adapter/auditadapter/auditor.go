// Package auditadapter conecta la gestión de cuentas con la bitácora común.
package auditadapter

import (
	"context"

	"github.com/metrocal/platform/apps/api/internal/platform/audit"
)

// Auditor adapta el recorder encadenado de la plataforma al puerto del
// módulo de autenticación.
type Auditor struct {
	recorder *audit.Recorder
}

// NewAuditor construye el adaptador.
func NewAuditor(recorder *audit.Recorder) *Auditor {
	return &Auditor{recorder: recorder}
}

// Record registra la acción en la bitácora append-only.
func (a *Auditor) Record(
	ctx context.Context, action, resourceType, resourceID string, payload map[string]any,
) error {
	return a.recorder.Record(ctx, audit.Event{
		Action:       action,
		ResourceType: resourceType,
		ResourceID:   resourceID,
		Payload:      payload,
	})
}
