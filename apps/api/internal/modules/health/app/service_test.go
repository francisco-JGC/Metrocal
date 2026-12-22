package app_test

import (
	"context"
	"testing"

	"github.com/metrocal/platform/apps/api/internal/modules/health/app"
	"github.com/metrocal/platform/apps/api/internal/modules/health/domain"
)

type fakeProbe struct {
	name     string
	status   domain.Status
	critical bool
}

func (f fakeProbe) Name() string   { return f.name }
func (f fakeProbe) Critical() bool { return f.critical }
func (f fakeProbe) Check(context.Context) domain.ComponentCheck {
	return domain.ComponentCheck{Status: f.status}
}

func TestLivenessNoConsultaDependencias(t *testing.T) {
	service := app.NewService("metrocal-api", "1.2.3",
		fakeProbe{name: "postgres", status: domain.StatusDown, critical: true})

	report := service.Liveness()
	if report.Status != domain.StatusOK {
		t.Fatalf("la sonda de vida no debe depender de PostgreSQL: %s", report.Status)
	}
	if len(report.Checks) != 0 {
		t.Fatal("la sonda de vida no debe incluir verificaciones")
	}
}

func TestReadinessAgregaElEstadoDeTodasLasDependencias(t *testing.T) {
	cases := []struct {
		name     string
		probes   []domain.Probe
		expected domain.Status
	}{
		{
			name: "todo operativo",
			probes: []domain.Probe{
				fakeProbe{name: "postgres", status: domain.StatusOK, critical: true},
				fakeProbe{name: "engine", status: domain.StatusOK, critical: true},
			},
			expected: domain.StatusOK,
		},
		{
			name: "dependencia critica caida",
			probes: []domain.Probe{
				fakeProbe{name: "postgres", status: domain.StatusDown, critical: true},
				fakeProbe{name: "engine", status: domain.StatusOK, critical: true},
			},
			expected: domain.StatusDown,
		},
		{
			name: "dependencia no critica caida solo degrada",
			probes: []domain.Probe{
				fakeProbe{name: "postgres", status: domain.StatusOK, critical: true},
				fakeProbe{name: "storage", status: domain.StatusDown, critical: false},
			},
			expected: domain.StatusDegraded,
		},
	}

	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			service := app.NewService("metrocal-api", "1.0.0", tc.probes...)
			report := service.Readiness(context.Background())

			if report.Status != tc.expected {
				t.Fatalf("estado %s, se esperaba %s", report.Status, tc.expected)
			}
			if len(report.Checks) != len(tc.probes) {
				t.Fatalf("se esperaban %d verificaciones, hay %d", len(tc.probes), len(report.Checks))
			}
		})
	}
}
