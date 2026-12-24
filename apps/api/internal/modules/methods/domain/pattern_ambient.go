package domain

import (
	"fmt"
	"math"
	"strings"
	"time"
)

// AmbientPatternInput es el alta de un equipo de medición ambiental
// (termohigrómetro / barómetro) en la tabla `rng_bd_patron_c6_l10`: las diez
// columnas del rango BD Patron!C6:L10 del libro original. Aquí no hay nada
// que derivar: todos los valores vienen del certificado del equipo.
//
// Nota del original: el rango físico del libro solo admite CINCO equipos y
// el laboratorio mantenía el catálogo SOBRESCRIBIENDO filas (NI-MCPPT-03 fue
// reemplazado por el 06). La plataforma no tiene ese límite.
type AmbientPatternInput struct {
	Code            string  `json:"code"`
	Brand           string  `json:"brand"`
	TMax            float64 `json:"t_max"`            // t máx (°C)
	TResolution     float64 `json:"t_resolution"`     // resolución t (°C)
	RHResolution    float64 `json:"rh_resolution"`    // resolución HR (%)
	TAccuracy       float64 `json:"t_accuracy"`       // exactitud ± t (<45 °C)
	RHAccuracy      float64 `json:"rh_accuracy"`      // exactitud ± HR (%)
	TUncertainty    float64 `json:"t_uncertainty"`    // certificado: incertidumbre t
	RHUncertainty   float64 `json:"rh_uncertainty"`   // certificado: incertidumbre HR
	CalibrationDate string  `json:"calibration_date"` // ISO AAAA-MM-DD
	// Datos solo de catálogo.
	Equipment       string `json:"equipment"`
	Traceability    string `json:"traceability"`
	Certificate     string `json:"certificate"`
	UsageType       string `json:"usage_type"`
	NextCalibration string `json:"next_calibration"`
}

// BuildAmbientPatternRow valida el alta y devuelve la fila de 10 columnas
// para `rng_bd_patron_c6_l10` (mismo orden que BD Patron!C6:L10).
func BuildAmbientPatternRow(input AmbientPatternInput) ([]any, error) {
	fail := func(format string, args ...any) ([]any, error) {
		return nil, fmt.Errorf("%w: %s", ErrInvalidPattern, fmt.Sprintf(format, args...))
	}
	if strings.TrimSpace(input.Code) == "" {
		return fail("el código es obligatorio")
	}
	for _, check := range []struct {
		name  string
		value float64
	}{
		{"t máx", input.TMax},
		{"resolución de t", input.TResolution},
		{"resolución de HR", input.RHResolution},
		{"exactitud de t", input.TAccuracy},
		{"exactitud de HR", input.RHAccuracy},
		{"incertidumbre de t del certificado", input.TUncertainty},
		{"incertidumbre de HR del certificado", input.RHUncertainty},
	} {
		if math.IsNaN(check.value) || math.IsInf(check.value, 0) {
			return fail("%s no es un número válido", check.name)
		}
	}
	// Las incertidumbres del certificado alimentan el cálculo (General!I9 e
	// I14): cero ≠ ausente, y un alta sin ellas no es un equipo calculable.
	if input.TUncertainty <= 0 || input.RHUncertainty <= 0 {
		return fail("las incertidumbres del certificado deben ser positivas")
	}
	var calibrationDate any
	if input.CalibrationDate != "" {
		if _, err := time.Parse("2006-01-02", input.CalibrationDate); err != nil {
			return fail("la fecha de calibración debe ser AAAA-MM-DD")
		}
		calibrationDate = input.CalibrationDate + "T00:00:00"
	}
	return []any{
		input.Code, input.Brand, input.TMax, input.TResolution, input.RHResolution,
		input.TAccuracy, input.RHAccuracy, input.TUncertainty, input.RHUncertainty,
		calibrationDate,
	}, nil
}
