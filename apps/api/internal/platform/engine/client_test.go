package engine_test

import (
	"context"
	"errors"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/metrocal/platform/apps/api/internal/modules/health/domain"
	"github.com/metrocal/platform/apps/api/internal/platform/engine"
)

const token = "token-interno-de-prueba-con-longitud-suficiente"

func TestClientePresentaElTokenInterno(t *testing.T) {
	var observed string
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		observed = r.Header.Get("Authorization")
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`[{"name":"promedio","min_args":1,"max_args":null,"description":"media"}]`))
	}))
	defer server.Close()

	client := engine.NewClient(server.URL, token, 2*time.Second)
	catalog, err := client.FunctionCatalog(context.Background())
	if err != nil {
		t.Fatalf("no deberia fallar: %v", err)
	}
	if observed != "Bearer "+token {
		t.Fatalf("cabecera de autorizacion inesperada: %q", observed)
	}
	if len(catalog) != 1 || catalog[0].Name != "promedio" {
		t.Fatalf("catalogo inesperado: %+v", catalog)
	}
}

func TestClientePropagaLosErroresRemotos(t *testing.T) {
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(http.StatusUnprocessableEntity)
		_, _ = w.Write([]byte(`{"title":"error_de_calculo"}`))
	}))
	defer server.Close()

	client := engine.NewClient(server.URL, token, 2*time.Second)
	_, err := client.Evaluate(context.Background(), map[string]any{})

	var remote *engine.RemoteError
	if !errors.As(err, &remote) {
		t.Fatalf("se esperaba un RemoteError, se obtuvo %v", err)
	}
	if remote.StatusCode != http.StatusUnprocessableEntity {
		t.Fatalf("codigo inesperado: %d", remote.StatusCode)
	}
}

func TestLaSondaReportaCaidaCuandoElMotorNoResponde(t *testing.T) {
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(http.StatusInternalServerError)
	}))
	server.Close() // el motor no esta escuchando

	probe := engine.NewProbe(engine.NewClient(server.URL, token, 500*time.Millisecond))
	check := probe.Check(context.Background())

	if check.Status != domain.StatusDown {
		t.Fatalf("estado %s, se esperaba %s", check.Status, domain.StatusDown)
	}
	if !probe.Critical() {
		t.Fatal("el motor debe considerarse dependencia critica")
	}
}
