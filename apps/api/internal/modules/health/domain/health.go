// Package domain contiene el modelo de salud del sistema.
//
// Es el nucleo del modulo: no conoce HTTP, PostgreSQL ni el motor de calculo.
// Solo declara el puerto que deben implementar los adaptadores.
package domain

import "context"

// Status describe el estado de un componente.
type Status string

// Estados posibles.
const (
	StatusOK       Status = "ok"
	StatusDegraded Status = "degraded"
	StatusDown     Status = "down"
)

// ComponentCheck es el resultado de verificar una dependencia.
type ComponentCheck struct {
	Status    Status  `json:"status"`
	Detail    string  `json:"detail,omitempty"`
	LatencyMS float64 `json:"latency_ms,omitempty"`
}

// Report agrega el estado de todas las dependencias.
type Report struct {
	Status  Status                    `json:"status"`
	Service string                    `json:"service"`
	Version string                    `json:"version"`
	Checks  map[string]ComponentCheck `json:"checks"`
}

// Probe es el puerto que implementa cada adaptador verificable.
type Probe interface {
	// Name identifica la dependencia en el informe.
	Name() string
	// Check verifica la dependencia. No debe entrar en panico ni bloquearse
	// indefinidamente: el contexto define el limite de tiempo.
	Check(ctx context.Context) ComponentCheck
	// Critical indica si un fallo deja al servicio fuera de servicio.
	Critical() bool
}

// Aggregate combina los resultados en un estado global.
//
// Una dependencia critica caida deja el servicio fuera de servicio; una no
// critica solo lo degrada.
func Aggregate(checks map[string]ComponentCheck, critical map[string]bool) Status {
	overall := StatusOK
	for name, check := range checks {
		switch check.Status {
		case StatusDown:
			if critical[name] {
				return StatusDown
			}
			overall = StatusDegraded
		case StatusDegraded:
			overall = StatusDegraded
		case StatusOK:
		}
	}
	return overall
}
