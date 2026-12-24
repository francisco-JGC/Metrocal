package domain

import (
	"errors"
	"math"
	"testing"
)

// Prueba dorada: con las entradas tecleadas de la masa real
// «NI-MCPM-JM-02 (20mg)» (clase F1, acero inoxidable), la derivación debe
// reproducir EXACTAMENTE la fila que el libro original calculó.
func TestDeriveMassPatternGolden(t *testing.T) {
	tolerance := ReferenceTable{Rows: [][]any{
		{0.003, 0.01, 0.03, 0.1, 0.3, nil, nil}, // mN = 0.02 g (en mg por clase)
	}}
	nominals := ReferenceTable{Rows: [][]any{{0.02}}}
	classes := ReferenceTable{Rows: [][]any{
		{"E1"}, {"E2"}, {"F1"}, {"F2"}, {"M1"}, {"M2"}, {"M3"},
	}}
	densities := ReferenceTable{Rows: [][]any{
		{"acero inoxidable", 7950.0, 70.0},
		{"hierro", 7800.0, 100.0},
	}}
	input := CalculablePatternInput{
		Code:                   "NI-MCPM-TEST (20mg)",
		Class:                  "F1",
		NominalMass:            0.02,
		CertificateError:       2e-06,
		CertificateUncertainty: 1.1e-05,
		Material:               "acero inoxidable",
		CalibrationDate:        "2019-08-22",
	}
	derived, row, err := DeriveMassPattern(input, tolerance, nominals, classes, densities)
	if err != nil {
		t.Fatalf("derivación: %v", err)
	}
	expect := map[string]struct{ got, want float64 }{
		"mc":       {derived.ConventionalMass, 0.020002},
		"deriva":   {derived.DriftMax, 4e-05},
		"u_deriva": {derived.DriftUncertainty, 2.3094010767585035e-05},
		"mpe":      {derived.MPE, 3e-05},
		"densidad": {derived.Density, 7950},
		"u_dens":   {derived.DensityUncertainty, 70},
		"limite+":  {derived.UpperLimit, 0.020019},
		"limite-":  {derived.LowerLimit, 0.019981},
	}
	for name, pair := range expect {
		if math.Abs(pair.got-pair.want) > 1e-15*math.Max(1, math.Abs(pair.want)) {
			t.Errorf("%s: obtenido %v, el libro tiene %v", name, pair.got, pair.want)
		}
	}
	if len(row) != 19 {
		t.Fatalf("la fila debe tener 19 columnas, tiene %d", len(row))
	}
	if row[12] != "2019-08-22T00:00:00" {
		t.Errorf("fecha de calibración en la fila: %v", row[12])
	}

	// Donde el libro degrada en silencio, aquí se rechaza con el motivo.
	for _, bad := range []CalculablePatternInput{
		{Code: "X", Class: "F9", NominalMass: 0.02, Material: "acero inoxidable"},
		{Code: "X", Class: "F1", NominalMass: 0.021, Material: "acero inoxidable"},
		{Code: "X", Class: "F1", NominalMass: 0.02, Material: "unobtainium"},
		{Code: "X", Class: "M2", NominalMass: 0.02, Material: "hierro"}, // tolerancia vacía
	} {
		if _, _, err := DeriveMassPattern(bad, tolerance, nominals, classes, densities); !errors.Is(err, ErrInvalidPattern) {
			t.Errorf("entrada %v: debía rechazarse con ErrInvalidPattern, err=%v", bad, err)
		}
	}
}

// El alta ambiental reproduce el orden exacto del rango BD Patron!C6:L10.
func TestBuildAmbientPatternRow(t *testing.T) {
	row, err := BuildAmbientPatternRow(AmbientPatternInput{
		Code: "NI-MCPPT-09", Brand: "Fluke 971", TMax: 60,
		TResolution: 0.1, RHResolution: 0.1, TAccuracy: 0.5, RHAccuracy: 2.5,
		TUncertainty: 0.3, RHUncertainty: 1.3, CalibrationDate: "2026-11-23",
	})
	if err != nil {
		t.Fatalf("alta válida rechazada: %v", err)
	}
	if len(row) != 10 || row[0] != "NI-MCPPT-09" || row[7] != 0.3 || row[8] != 1.3 {
		t.Fatalf("fila inesperada: %v", row)
	}
	if row[9] != "2026-11-23T00:00:00" {
		t.Fatalf("fecha: %v", row[9])
	}
	if _, err := BuildAmbientPatternRow(AmbientPatternInput{
		Code: "X", TUncertainty: 0, RHUncertainty: 1,
	}); !errors.Is(err, ErrInvalidPattern) {
		t.Fatalf("incertidumbre cero debía rechazarse, err=%v", err)
	}
}
