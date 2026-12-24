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
	data := BuildProfile(run, definition, session, profile, nil)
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

	plain := BuildProfile(run, definition,
		&domain.Session{Details: map[string]string{"Acreditado": "No"}}, profile, nil)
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

// Tabla en la segunda unidad: con el equipo en kg y conversión pedida en lb,
// el libro convierte la tabla principal con CONVERT(x,"kg","lbm") en la hoja
// de impresión. Aquí la misma conversión, también de presentación.
func TestResultsRealSecondaryConversion(t *testing.T) {
	number := func(value float64) domain.EngineValue {
		return domain.EngineValue{Kind: "number", Value: value}
	}
	run := domain.Run{
		Inputs: map[string]domain.EngineValue{
			"UnidadEscala":              {Kind: "text", Value: "kg"},
			"c_ku_e_w34":                {Kind: "text", Value: "lb"},
			"repetibilidad__indicacion": {Kind: "array", Value: []any{map[string]any{"kind": "number", "value": 10.0}}},
			"excentricidad__indicacion": {Kind: "array", Value: []any{map[string]any{"kind": "number", "value": 10.0}}},
		},
		Intermediate: map[string]domain.EngineValue{
			"c_calibracion_c16": number(0.01),
			"c_ku_e_t21":        number(10),
			"c_ku_e_u21":        number(10),
			"c_ku_e_v21":        number(0),
			"c_ku_e_x21":        number(0.013),
			"c_ku_e_y21":        number(0.0001),
			"u_rep":             number(0.02),
			"c_calibracion_c52": number(0.04),
		},
	}
	table := resultsReal(run, domain.CertificateBlock{Rows: "secundaria"}, 2)
	if len(table.Rows) != 1 {
		t.Fatalf("la tabla convertida debe tener 1 fila, tiene %d", len(table.Rows))
	}
	// 10 kg → 22,05 lb con los decimales del bloque (decim=2).
	if table.Rows[0].Mass != "22,05" {
		t.Fatalf("masa convertida: %q", table.Rows[0].Mass)
	}
	if table.Unit != "lb" {
		t.Fatalf("la tabla convertida se expresa en lb, no %q", table.Unit)
	}

	// Con el equipo en g y conversión a kg, el libro deja la tabla vacía
	// (kU(E)!36-46 exige equipo en lb): aquí igual, jamás se inventa.
	run.Inputs["UnidadEscala"] = domain.EngineValue{Kind: "text", Value: "g"}
	run.Inputs["c_ku_e_w34"] = domain.EngineValue{Kind: "text", Value: "kg"}
	empty := resultsReal(run, domain.CertificateBlock{Rows: "secundaria"}, 2)
	if len(empty.Rows) != 0 {
		t.Fatalf("g→kg debe quedar vacía como en el libro, tiene %d filas", len(empty.Rows))
	}
}
