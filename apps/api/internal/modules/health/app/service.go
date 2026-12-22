// Package app contiene los casos de uso del modulo de salud.
package app

import (
	"context"
	"sync"

	"github.com/metrocal/platform/apps/api/internal/modules/health/domain"
)

// Service resuelve el estado de disponibilidad del sistema.
type Service struct {
	service string
	version string
	probes  []domain.Probe
}

// NewService construye el caso de uso con sus dependencias inyectadas.
func NewService(service, version string, probes ...domain.Probe) *Service {
	return &Service{service: service, version: version, probes: probes}
}

// Liveness indica que el proceso responde. No consulta dependencias.
func (s *Service) Liveness() domain.Report {
	return domain.Report{
		Status:  domain.StatusOK,
		Service: s.service,
		Version: s.version,
		Checks:  map[string]domain.ComponentCheck{},
	}
}

// Readiness verifica todas las dependencias en paralelo.
func (s *Service) Readiness(ctx context.Context) domain.Report {
	checks := make(map[string]domain.ComponentCheck, len(s.probes))
	critical := make(map[string]bool, len(s.probes))

	var (
		mu sync.Mutex
		wg sync.WaitGroup
	)

	for _, probe := range s.probes {
		wg.Add(1)
		go func(p domain.Probe) {
			defer wg.Done()
			result := p.Check(ctx)
			mu.Lock()
			checks[p.Name()] = result
			critical[p.Name()] = p.Critical()
			mu.Unlock()
		}(probe)
	}
	wg.Wait()

	return domain.Report{
		Status:  domain.Aggregate(checks, critical),
		Service: s.service,
		Version: s.version,
		Checks:  checks,
	}
}
