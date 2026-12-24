package certificate

import (
	"strings"
	"testing"

	"github.com/metrocal/platform/apps/api/internal/modules/methods/domain"
)

// La nota de acreditación del pie aparece solo cuando la captura marcó
// «¿Equipo acreditado?» (el `creditable` del sistema real); nunca cambia la
// hoja, solo el pie. La tabla en la segunda unidad solo existe si se pidió
// la tabla de conversión en el cierre.
func TestBuildProfileAccreditationAndSecondaryTable(t *testing.T) {
	run := domain.Run{ID: "run-0001-test", Status: "ok"}
	definition := domain.Definition{}
	profile := domain.CertificateProfile{
		Name: "+ONA_lb_kg",
		Blocks: []domain.CertificateBlock{
			{Type: "results_real", Title: "Tabla principal"},
			{Type: "results_real", Title: "Tabla secundaria", Rows: "secundaria"},
		},
	}

	session := &domain.Session{Details: map[string]string{"Acreditado": "Sí"}}
	data := BuildProfile(run, definition, session, profile)
	if !data.Accredited {
		t.Fatalf("con Acreditado=Sí el documento debe llevar la nota de acreditación")
	}
	// Sin c_ku_e_w34 en la ejecución, la tabla secundaria no debe existir.
	for _, block := range data.Blocks {
		if block.Title == "Tabla secundaria" {
			t.Fatalf("la tabla secundaria no debe renderizarse sin tabla de conversión pedida")
		}
	}

	html, err := RenderProfileString(data)
	if err != nil {
		t.Fatalf("render: %v", err)
	}
	if !strings.Contains(html, "dentro del alcances de acreditación") {
		t.Fatalf("el pie debe llevar el texto literal de acreditación de la referencia")
	}

	plain := BuildProfile(run, definition, &domain.Session{Details: map[string]string{"Acreditado": "No"}}, profile)
	if plain.Accredited {
		t.Fatalf("con Acreditado=No no debe haber nota de acreditación")
	}
	htmlPlain, err := RenderProfileString(plain)
	if err != nil {
		t.Fatalf("render sin acreditar: %v", err)
	}
	if strings.Contains(htmlPlain, "dentro del alcances de acreditación") {
		t.Fatalf("el pie no debe llevar la nota cuando el servicio no es acreditado")
	}
}
