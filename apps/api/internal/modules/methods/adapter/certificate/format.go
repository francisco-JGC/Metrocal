package certificate

import (
	"math"
	"strconv"
	"strings"
)

// Formato numérico del certificado (SOLO presentación, jamás cálculo):
// coma decimal y espacio fino de millares (estilo SI, el de los certificados
// emitidos por el laboratorio), decimales fijados por la resolución d, e
// incertidumbre expresada en cifras significativas.

// thinSpace es el separador de millares de los certificados (U+202F).
const thinSpace = " "

// formatSI imprime un número con decimales fijos, coma decimal y millares.
func formatSI(value float64, decimals int) string {
	if decimals < 0 {
		decimals = 0
	}
	text := strconv.FormatFloat(value, 'f', decimals, 64)
	negative := strings.HasPrefix(text, "-")
	text = strings.TrimPrefix(text, "-")
	integer, fraction, _ := strings.Cut(text, ".")
	var grouped strings.Builder
	for index, digit := range integer {
		if index > 0 && (len(integer)-index)%3 == 0 {
			grouped.WriteString(thinSpace)
		}
		grouped.WriteRune(digit)
	}
	out := grouped.String()
	if fraction != "" {
		out += "," + fraction
	}
	if negative && strings.Trim(out, "0, ") != "" {
		out = "-" + out
	}
	return out
}

// uncertaintyDecimals decide los decimales de presentación de una
// incertidumbre expandida, en cifras significativas:
// ≥10 → 0 decimales; 1–10 → 1 decimal; <1 → dos cifras significativas.
func uncertaintyDecimals(value float64) int {
	magnitude := math.Abs(value)
	switch {
	case magnitude == 0:
		return 1
	case magnitude >= 10:
		return 0
	case magnitude >= 1:
		return 1
	default:
		// Posición de la primera cifra significativa + 1 (dos cifras).
		exponent := int(math.Floor(math.Log10(magnitude)))
		return -exponent + 1
	}
}

// formatUncertaintySI imprime una incertidumbre en cifras significativas y
// devuelve también los decimales usados (la repetibilidad y la excentricidad
// del certificado adoptan los decimales de la incertidumbre).
func formatUncertaintySI(value float64) (string, int) {
	decimals := uncertaintyDecimals(value)
	return formatSI(value, decimals), decimals
}

// reportedUncertainty aplica la regla de presentación del laboratorio:
// la incertidumbre reportada nunca es menor que la CMC del punto.
//
// Regla tomada del sistema de producción de Metrocal (el libro no la aplica
// en sus hojas de presentación); pendiente de ratificación expresa. El valor
// calculado queda intacto en la ejecución y su traza.
func reportedUncertainty(uncertainty float64, uncertaintyOK bool, cmc float64, cmcOK bool) (float64, bool) {
	switch {
	case uncertaintyOK && cmcOK:
		return math.Max(uncertainty, cmc), true
	case uncertaintyOK:
		return uncertainty, true
	case cmcOK:
		return cmc, true
	default:
		return 0, false
	}
}
