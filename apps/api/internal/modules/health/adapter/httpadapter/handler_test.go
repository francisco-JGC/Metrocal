package httpadapter_test

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/go-chi/chi/v5"

	"github.com/metrocal/platform/apps/api/internal/modules/health/adapter/httpadapter"
	"github.com/metrocal/platform/apps/api/internal/modules/health/app"
	"github.com/metrocal/platform/apps/api/internal/modules/health/domain"
)

type probe struct {
	status domain.Status
}

func (p probe) Name() string   { return "postgres" }
func (p probe) Critical() bool { return true }
func (p probe) Check(context.Context) domain.ComponentCheck {
	return domain.ComponentCheck{Status: p.status}
}

func newRouter(status domain.Status) http.Handler {
	r := chi.NewRouter()
	httpadapter.NewHandler(app.NewService("metrocal-api", "0.1.0", probe{status: status})).Routes(r)
	return r
}

func TestReadyzReturns200WhenEverythingIsOperational(t *testing.T) {
	rec := httptest.NewRecorder()
	newRouter(domain.StatusOK).ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/readyz", nil))

	if rec.Code != http.StatusOK {
		t.Fatalf("codigo %d", rec.Code)
	}
	var report domain.Report
	if err := json.Unmarshal(rec.Body.Bytes(), &report); err != nil {
		t.Fatalf("respuesta ilegible: %v", err)
	}
	if report.Status != domain.StatusOK || report.Service != "metrocal-api" {
		t.Fatalf("informe inesperado: %+v", report)
	}
}

func TestReadyzReturns503WhenACriticalDependencyFails(t *testing.T) {
	rec := httptest.NewRecorder()
	newRouter(domain.StatusDown).ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/readyz", nil))

	if rec.Code != http.StatusServiceUnavailable {
		t.Fatalf("codigo %d, se esperaba 503", rec.Code)
	}
}

func TestHealthzRespondsEvenIfDependenciesFail(t *testing.T) {
	rec := httptest.NewRecorder()
	newRouter(domain.StatusDown).ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/healthz", nil))

	if rec.Code != http.StatusOK {
		t.Fatalf("codigo %d, se esperaba 200", rec.Code)
	}
}
