package domain

import (
	"errors"
	"fmt"
	"math"
	"strings"
	"time"
)

// ErrInvalidPattern señala datos de alta de patrón no admisibles.
var ErrInvalidPattern = errors.New("datos de patrón no admisibles")

// CalculablePatternInput es el alta de una masa patrón CALCULABLE: lo que el
// laboratorio teclea en BD Patron del libro original. Todo lo demás se
// DERIVA con las fórmulas extraídas de esa hoja, jamás inventadas.
type CalculablePatternInput struct {
	Code                   string  `json:"code"`
	Brand                  string  `json:"brand"`
	Class                  string  `json:"class"`
	NominalMass            float64 `json:"nominal_mass"`            // mN, en g
	CertificateError       float64 `json:"certificate_error"`       // δmc, en g
	CertificateUncertainty float64 `json:"certificate_uncertainty"` // U del certificado, en g
	Material               string  `json:"material"`
	CalibrationDate        string  `json:"calibration_date"` // ISO AAAA-MM-DD
	Traceability           string  `json:"traceability"`     // laboratorio / certificado
	// Datos solo de catálogo (no infieren en resultados).
	NextCalibration string `json:"next_calibration"`
	Certificate     string `json:"certificate"`
	UsageType       string `json:"usage_type"`
}

// CalculablePatternDerived son los valores derivados por extracción de las
// fórmulas de BD Patron (fila tipo 15 del libro original).
type CalculablePatternDerived struct {
	ConventionalMass   float64 `json:"conventional_mass"`   // H: mN + δmc
	DriftMax           float64 `json:"drift_max"`           // J: 4·mpe/3
	DriftUncertainty   float64 `json:"drift_uncertainty"`   // K: J/√3
	MPE                float64 `json:"mpe"`                 // M: tolerancia(mN, clase)·0.001
	Density            float64 `json:"density"`             // Q: ρ(material)
	DensityUncertainty float64 `json:"density_uncertainty"` // R: u(ρ)(material)
	UpperLimit         float64 `json:"upper_limit"`         // S: mN + (mpe − U)
	LowerLimit         float64 `json:"lower_limit"`         // T: mN − (mpe − U)
}

func tableNumber(value any) (float64, bool) {
	number, ok := value.(float64)
	return number, ok
}

func tableText(value any) string {
	text, _ := value.(string)
	return strings.TrimSpace(text)
}

// DeriveMassPattern aplica las derivaciones del libro y devuelve los valores
// derivados y la fila completa (19 columnas) lista para tblbd_patronmasa.
//
// Diferencia deliberada y documentada frente al libro: donde el original
// degrada en silencio (material desconocido → densidad 0; mN o clase fuera
// de las tablas → #N/A), aquí el alta se RECHAZA con el motivo.
func DeriveMassPattern(
	input CalculablePatternInput,
	tolerance, nominals, classes, densities ReferenceTable,
) (CalculablePatternDerived, []any, error) {
	var derived CalculablePatternDerived
	fail := func(format string, args ...any) (CalculablePatternDerived, []any, error) {
		return derived, nil, fmt.Errorf("%w: %s", ErrInvalidPattern, fmt.Sprintf(format, args...))
	}

	if strings.TrimSpace(input.Code) == "" {
		return fail("el código es obligatorio")
	}
	for _, check := range []struct {
		name  string
		value float64
	}{
		{"masa nominal", input.NominalMass},
		{"error del certificado", input.CertificateError},
		{"incertidumbre del certificado", input.CertificateUncertainty},
	} {
		if math.IsNaN(check.value) || math.IsInf(check.value, 0) {
			return fail("%s no es un número válido", check.name)
		}
	}
	if input.NominalMass <= 0 {
		return fail("la masa nominal debe ser positiva (en gramos)")
	}
	if input.CalibrationDate != "" {
		if _, err := time.Parse("2006-01-02", input.CalibrationDate); err != nil {
			return fail("la fecha de calibración debe ser AAAA-MM-DD")
		}
	}

	// Clase → columna de la tabla de tolerancias (MATCH exacto, como el libro).
	classIndex := -1
	for index, row := range classes.Rows {
		if len(row) > 0 && tableText(row[0]) == strings.TrimSpace(input.Class) {
			classIndex = index
			break
		}
	}
	if classIndex < 0 {
		options := make([]string, 0, len(classes.Rows))
		for _, row := range classes.Rows {
			if len(row) > 0 {
				options = append(options, tableText(row[0]))
			}
		}
		return fail("clase «%s» desconocida; clases OIML del método: %s",
			input.Class, strings.Join(options, ", "))
	}

	// Masa nominal → fila de tolerancias (MATCH exacto: el libro no interpola).
	nominalIndex := -1
	for index, row := range nominals.Rows {
		if len(row) > 0 {
			if number, ok := tableNumber(row[0]); ok && number == input.NominalMass {
				nominalIndex = index
				break
			}
		}
	}
	if nominalIndex < 0 {
		return fail("la masa nominal %v g no está en la tabla de nominales del método "+
			"(el libro exige coincidencia exacta)", input.NominalMass)
	}
	if nominalIndex >= len(tolerance.Rows) || classIndex >= len(tolerance.Rows[nominalIndex]) {
		return fail("la tabla de tolerancias no cubre esa combinación")
	}
	toleranceMg, ok := tableNumber(tolerance.Rows[nominalIndex][classIndex])
	if !ok {
		return fail("la clase %s no tiene tolerancia definida para mN = %v g",
			input.Class, input.NominalMass)
	}

	// Material → densidad (VLOOKUP exacto; el 0 silencioso del libro se rechaza).
	density, densityUncertainty := 0.0, 0.0
	found := false
	for _, row := range densities.Rows {
		if len(row) >= 3 && tableText(row[0]) == strings.TrimSpace(input.Material) {
			density, _ = tableNumber(row[1])
			densityUncertainty, _ = tableNumber(row[2])
			found = true
			break
		}
	}
	if !found {
		options := make([]string, 0, len(densities.Rows))
		for _, row := range densities.Rows {
			if len(row) > 0 {
				options = append(options, tableText(row[0]))
			}
		}
		return fail("material «%s» sin densidad en el método; admitidos: %s",
			input.Material, strings.Join(options, ", "))
	}

	derived = CalculablePatternDerived{
		ConventionalMass:   input.NominalMass + input.CertificateError,
		MPE:                toleranceMg * 0.001,
		Density:            density,
		DensityUncertainty: densityUncertainty,
	}
	derived.DriftMax = 4 * derived.MPE / 3
	derived.DriftUncertainty = derived.DriftMax / math.Sqrt(3)
	derived.UpperLimit = input.NominalMass + (derived.MPE - input.CertificateUncertainty)
	derived.LowerLimit = input.NominalMass - (derived.MPE - input.CertificateUncertainty)

	var calibrationDate any
	if input.CalibrationDate != "" {
		calibrationDate = input.CalibrationDate + "T00:00:00"
	}
	// Las 19 columnas de tblbd_patronmasa; la primera (índice) la pone quien
	// añade la fila. Col 11 (fecha de revisión) queda vacía como en el libro.
	row := []any{
		nil, input.Code, input.Brand, input.Class,
		input.NominalMass, input.CertificateError, derived.ConventionalMass,
		input.CertificateUncertainty, derived.DriftMax, derived.DriftUncertainty,
		nil, derived.MPE, calibrationDate, input.Traceability, input.Material,
		derived.Density, derived.DensityUncertainty,
		derived.UpperLimit, derived.LowerLimit,
	}
	return derived, row, nil
}
