package certificate

// Bloques del formato real del certificado de balanzas (NI-MCIT-B-01),
// reconstruido del certificado emitido por el laboratorio. Todo es capa de
// presentación sobre la ejecución persistida: ningún valor se altera y la
// marca de BORRADOR es obligatoria mientras no haya aprobación de Metrocal.

import (
	"fmt"
	"sort"
	"strings"

	"github.com/metrocal/platform/apps/api/internal/modules/methods/domain"
)

// Textos literales del certificado real. Un perfil puede sustituirlos con el
// campo `text` de su bloque; en blanco, se imprimen estos.
const (
	methodTextDefault = "Las pruebas se realizaron con NI-MCIT-B-01 " +
		"Instrucción para calibración de instrumentos de pesaje de " +
		"funcionamiento no automático."
	uncertaintyTextDefault = "La incertidumbre de las medición se obtuvo " +
		"multiplicando la incertidumbre estándar combinada por un factor de " +
		"cobertura k = 2, con el que se alcanza un nivel de confianza de " +
		"aproximadamente el 95 %. La incertidumbre estándar de la medición se " +
		"determinó conforme a Guía para la Expresión de la Incertidumbre de la " +
		"Medida, BIPM-IEC-IFCC-ISO-IUPAC-IUPAP-OIML, en la cual se toma en " +
		"cuenta la incertidumbre de los patrones, del método de calibración, de " +
		"los factores de influencia durante la calibración y del equipo sujeto " +
		"a calibración."
)

// observationsFixed son las cláusulas que cierran las observaciones de todo
// certificado emitido por el laboratorio.
var observationsFixed = []string{
	"Es responsabilidad del encargado del instrumento establecer la frecuencia del servicio de calibración.",
	"El error corresponde al valor de la indicación del equipo menos el valor convencional de la masa de referencia.",
	"Los resultados emitidos en este certificado corresponden únicamente al objeto calibrado y a las magnitudes especificadas al momento de realizar el servicio.",
	"Este certificado de calibración no debe ser reproducido sin la aprobación del laboratorio, excepto cuando se reproduce en su totalidad.",
}

// Pair es un par etiqueta/valor del bloque de identificación.
type Pair struct {
	Label string
	Value string
}

// ResultRow es una fila de la tabla de resultados del formato real.
type ResultRow struct {
	Mass        string
	Indication  string
	Error       string
	Uncertainty string
}

// ResultsTable es la tabla de resultados del formato real: filas por punto y
// una sola celda de repetibilidad y de excentricidad (como el original).
type ResultsTable struct {
	Title         string
	Unit          string
	Rows          []ResultRow
	Repeatability string
	Eccentricity  string
}

// PatternRow es una fila de la tabla de patrones utilizados.
type PatternRow struct {
	Description  string
	Code         string
	Traceability string
	Calibrated   string
}

// numberOf extrae un número del motor.
func numberOf(value domain.EngineValue, found bool) (float64, bool) {
	if !found || value.Kind != "number" {
		return 0, false
	}
	number, ok := value.Value.(float64)
	return number, ok
}

// textOf extrae un texto plano del motor.
func textOf(value domain.EngineValue, found bool) string {
	if !found {
		return ""
	}
	text, _ := describe(value)
	if text == "—" {
		return ""
	}
	return text
}

// detail busca una clave en los datos administrativos de la sesión.
func detail(session *domain.Session, keys ...string) string {
	if session == nil {
		return ""
	}
	for _, key := range keys {
		if value, ok := session.Details[key]; ok && strings.TrimSpace(value) != "" {
			return value
		}
	}
	return ""
}

// orDefault imprime el marcador del original cuando el dato no se capturó.
func orDefault(value, fallback string) string {
	if strings.TrimSpace(value) == "" {
		return fallback
	}
	return value
}

// identificationPairs construye los 15 pares del bloque de identificación del
// certificado real, desde la sesión y la ejecución. Nada se inventa: lo no
// capturado se imprime como en el original ("N/A" / "No especificado").
func identificationPairs(run domain.Run, session *domain.Session) []Pair {
	number := ""
	if session != nil {
		number = session.CertificateNumber
	}
	if number == "" {
		number = "PROVISIONAL-" + run.ID[:8]
	}
	unit := textOf(lookup(run, "UnidadEscala"))
	resolution := ""
	if value, ok := numberOf(lookup(run, "c_calibracion_c16")); ok {
		resolution = strings.TrimSpace(formatSI(value, int(resolutionDecimalsOf(value))) + " " + unit)
	}
	rangeText := detail(session, "Rango de medida", "Rango")
	if rangeText == "" {
		minText := detail(session, "Rango de min", "Rango mínimo")
		maxText := detail(session, "Rango de max", "Rango máximo")
		if minText != "" && maxText != "" {
			rangeText = fmt.Sprintf("%s %s a %s %s", minText, unit, maxText, unit)
		}
	}
	var reference, instrument, client, address string
	if session != nil {
		reference = session.Reference
		instrument = session.InstrumentCode
		client = session.ClientName
		address = session.ClientAddress
	}
	return []Pair{
		{"Identificación del certificado", number + " (borrador)"},
		{"Código de servicio", orDefault(detail(session, "Código de servicio"), reference)},
		{"Fecha de calibración", orDefault(detail(session, "Fecha de calibración"),
			run.CreatedAt.Format("2006-01-02"))},
		{"Fecha de emisión de certificado", "No emitida — borrador sin validez oficial"},
		{"Fecha de próxima calibración", orDefault(detail(session, "Próxima calibración"), "No especificado")},
		{"Objeto de calibración",
			orDefault(detail(session, "Dispositivo", "Objeto de calibración", "Objeto"), "Balanza")},
		{"Fabricante/Marca", orDefault(detail(session, "Fabricante / Marca", "Marca"), "N/A")},
		{"Serie", orDefault(detail(session, "No. Serie", "Serie"), "N/A")},
		{"Modelo", orDefault(detail(session, "Modelo"), "N/A")},
		{"Rango de medida", orDefault(rangeText, "N/A")},
		{"Resolución", orDefault(resolution, "N/A")},
		{"Código de identificación", orDefault(instrument, "N/A")},
		{"Lugar de calibración", orDefault(detail(session, "Lugar de calibración"), "N/A")},
		{"Solicitante", orDefault(client, "N/A")},
		{"Dirección del solicitante", orDefault(address, "N/A")},
	}
}

// resolutionDecimalsOf cuenta los decimales de la resolución d (regla decim).
func resolutionDecimalsOf(resolution float64) int32 {
	text := strings.TrimRight(strings.TrimRight(fmt.Sprintf("%.10f", resolution), "0"), ".")
	if _, decimals, found := strings.Cut(text, "."); found {
		return int32(len(decimals))
	}
	return 0
}

// firstArrayNumber devuelve el primer elemento numérico de una serie del motor.
func firstArrayNumber(value domain.EngineValue, found bool) (float64, bool) {
	if !found || value.Kind != "array" {
		return 0, false
	}
	items, ok := value.Value.([]domain.EngineValue)
	if !ok {
		// Tras pasar por JSON la serie llega como []any de mapas.
		raw, ok := value.Value.([]any)
		if !ok || len(raw) == 0 {
			return 0, false
		}
		first, ok := raw[0].(map[string]any)
		if !ok || first["kind"] != "number" {
			return 0, false
		}
		number, ok := first["value"].(float64)
		return number, ok
	}
	if len(items) == 0 {
		return 0, false
	}
	return numberOf(items[0], true)
}

// resultsReal construye la tabla de resultados del formato real.
//
// Filas 21-31 (o 36-46, segunda unidad) de la zona de resultados importada:
// masa de referencia (t), indicación (u), error (v), U expandida (x) elevada
// a la CMC (y). Repetibilidad y excentricidad son una sola celda, con la
// regla del original: si la primera repetición/posición es 0 → "No aplica".
func resultsReal(run domain.Run, block domain.CertificateBlock, decim int32) ResultsTable {
	first, last := 21, 31
	// El libro tiene DOS mecanismos para la tabla en la segunda unidad:
	// con el equipo en lb, kU(E)!36-46 la calcula (lb→kg o lb→g); con el
	// equipo en kg o g, la hoja de impresión convierte la tabla principal
	// con CONVERT(x, unidad, "lbm"). `factor` reproduce esa conversión de
	// presentación; las combinaciones que el libro deja vacías (p. ej.
	// g→kg) quedan vacías también aquí.
	factor := 1.0
	scaleUnit := strings.ToLower(strings.TrimSpace(textOf(lookup(run, "UnidadEscala"))))
	conversionUnit := strings.ToLower(strings.TrimSpace(textOf(lookup(run, "c_ku_e_w34"))))
	if block.Rows == "secundaria" {
		switch {
		case scaleUnit == "lb":
			first, last = 36, 46
		case conversionUnit == "lb" && scaleUnit == "kg":
			factor = 1 / 0.45359237
		case conversionUnit == "lb" && scaleUnit == "g":
			factor = 1 / 453.59237
		default:
			first, last = 36, 46
		}
	}
	valueDecimals := int(decim)
	if block.ValueDecimalsOffset != nil {
		valueDecimals += int(*block.ValueDecimalsOffset)
	}
	if valueDecimals < 0 {
		valueDecimals = 0
	}

	cellNumber := func(letter string, row int) (float64, bool) {
		return numberOf(lookupIntermediate(run, fmt.Sprintf("c_ku_e_%s%d", letter, row)))
	}
	table := ResultsTable{Title: block.Title}
	if unit := textOf(lookup(run, "UnidadEscala")); block.Rows != "secundaria" {
		table.Unit = unit
	} else {
		table.Unit = textOf(lookup(run, "c_ku_e_w34"))
	}

	lastUncertaintyDecimals := 0
	for row := first; row <= last; row++ {
		indication, okIndication := cellNumber("u", row)
		if !okIndication {
			continue
		}
		indication *= factor
		mass, _ := cellNumber("t", row)
		mass *= factor
		pointError, _ := cellNumber("v", row)
		pointError *= factor
		uncertainty, okU := cellNumber("x", row)
		uncertainty *= factor
		cmc, okCMC := cellNumber("y", row)
		cmc *= factor
		reported, okReported := reportedUncertainty(uncertainty, okU, cmc, okCMC)
		uncertaintyText := "—"
		if okReported {
			var decimals int
			uncertaintyText, decimals = formatUncertaintySI(reported)
			lastUncertaintyDecimals = decimals
		}
		table.Rows = append(table.Rows, ResultRow{
			Mass:        formatSI(mass, valueDecimals),
			Indication:  formatSI(indication, valueDecimals),
			Error:       formatSI(pointError, valueDecimals),
			Uncertainty: uncertaintyText,
		})
	}

	// Repetibilidad (u_rep) y excentricidad máxima (C52), con la regla del
	// original: primera lectura en 0 → la prueba no aplica. Se imprimen con
	// los decimales de la última incertidumbre, como el certificado real.
	table.Repeatability = singleTestValue(
		run, "u_rep", "repetibilidad__indicacion", lastUncertaintyDecimals, factor)
	table.Eccentricity = singleTestValue(
		run, "c_calibracion_c52", "excentricidad__indicacion", lastUncertaintyDecimals, factor)
	return table
}

// singleTestValue imprime u_rep o la desviación máxima de excentricidad,
// convertida a la segunda unidad cuando aplica (H46/J46 del original).
func singleTestValue(run domain.Run, key, firstReadingKey string, decimals int, factor float64) string {
	if first, ok := firstArrayNumber(run.Inputs[firstReadingKey],
		run.Inputs[firstReadingKey].Kind != ""); ok && first == 0 {
		return "No aplica (N/A)"
	}
	value, ok := numberOf(lookup(run, key))
	if !ok {
		return "—"
	}
	return formatSI(value*factor, decimals)
}

// lookupIntermediate busca primero en intermedios (la zona de resultados del
// método vive ahí) y después en resultados.
func lookupIntermediate(run domain.Run, key string) (domain.EngineValue, bool) {
	if value, found := run.Intermediate[key]; found {
		return value, true
	}
	if value, found := run.Results[key]; found {
		return value, true
	}
	return domain.EngineValue{}, false
}

// environmentLines imprime las condiciones ambientales del certificado real:
// media ± exactitud del equipo, con un decimal (FIXED(x,1) del original).
func environmentLines(run domain.Run) []string {
	line := func(label, meanKey, halfKey, unit string) (string, bool) {
		mean, okMean := numberOf(lookup(run, meanKey))
		half, okHalf := numberOf(lookup(run, halfKey))
		if !okMean {
			return "", false
		}
		if okHalf {
			return fmt.Sprintf("%s ( %s ± %s ) %s", label,
				formatSI(mean, 1), formatSI(half, 1), unit), true
		}
		return fmt.Sprintf("%s %s %s", label, formatSI(mean, 1), unit), true
	}
	lines := make([]string, 0, 2)
	if text, ok := line("Temperatura", "c_general_i8", "c_general_i9", "°C"); ok {
		lines = append(lines, text)
	}
	if text, ok := line("Humedad", "c_general_i13", "c_general_i14", "%"); ok {
		lines = append(lines, text)
	}
	return lines
}

// usedPatternCodes reúne los códigos de patrón usados por la ejecución:
// las composiciones de masas por punto y el equipo ambiental.
func usedPatternCodes(run domain.Run) (masses []string, ambient string) {
	seen := map[string]bool{}
	for key, value := range run.Inputs {
		if !strings.HasPrefix(key, "comp_punto_") || !strings.HasSuffix(key, "__codigo") {
			continue
		}
		if value.Kind != "array" {
			continue
		}
		appendCode := func(kind string, raw any) {
			if kind != "text" {
				return
			}
			code, ok := raw.(string)
			if !ok || strings.TrimSpace(code) == "" || seen[code] {
				return
			}
			seen[code] = true
			masses = append(masses, code)
		}
		switch items := value.Value.(type) {
		case []domain.EngineValue:
			for _, item := range items {
				appendCode(item.Kind, item.Value)
			}
		case []any:
			for _, item := range items {
				if cell, ok := item.(map[string]any); ok {
					kind, _ := cell["kind"].(string)
					appendCode(kind, cell["value"])
				}
			}
		}
	}
	sort.Strings(masses)
	ambient = textOf(lookup(run, "c_general_i4"))
	return masses, ambient
}

// patternsTable resuelve los códigos usados contra los catálogos del método.
// Un código que no exista en el catálogo se imprime igualmente, marcado como
// no encontrado: jamás se omite en silencio.
// patternsTable arma la «Descripción de patrones utilizados»: identidad y
// trazabilidad desde las tablas de referencia del método, y la PRÓXIMA
// calibración desde el catálogo de patrones (como el sistema real); sin
// entrada en el catálogo se imprime «—», nunca otra fecha en su lugar.
func patternsTable(
	run domain.Run, definition domain.Definition, nextCalibrations map[string]string,
) []PatternRow {
	var catalog, ambientCatalog *domain.ReferenceTable
	for index := range definition.ReferenceTables {
		switch definition.ReferenceTables[index].Name {
		case "tblbd_patronmasa":
			catalog = &definition.ReferenceTables[index]
		case "rng_bd_patron_c6_l10":
			ambientCatalog = &definition.ReferenceTables[index]
		}
	}
	cell := func(row []any, index int) string {
		if index < len(row) && row[index] != nil {
			return strings.TrimSpace(fmt.Sprint(row[index]))
		}
		return ""
	}
	next := func(code string) string {
		if value, found := nextCalibrations[strings.TrimSpace(code)]; found && value != "" {
			return value
		}
		return "—"
	}

	var rows []PatternRow
	masses, ambient := usedPatternCodes(run)
	if ambient != "" {
		row := PatternRow{Description: "Equipo de medición ambiental", Code: ambient,
			Traceability: "no encontrado en el catálogo", Calibrated: next(ambient)}
		if ambientCatalog != nil {
			for _, record := range ambientCatalog.Rows {
				if cell(record, 0) == ambient {
					row.Description = strings.TrimSpace("Termohigrómetro " + cell(record, 1))
					row.Traceability = "Catálogo de equipos ambientales del método"
					break
				}
			}
		}
		rows = append(rows, row)
	}
	for _, code := range masses {
		row := PatternRow{Description: "Masa patrón", Code: code,
			Traceability: "no encontrado en el catálogo", Calibrated: next(code)}
		if catalog != nil {
			for _, record := range catalog.Rows {
				// Columnas del catálogo: c2 código, c3 marca, c4 clase,
				// c13 fecha de calibración, c14 laboratorio/certificado.
				if cell(record, 1) == code {
					class := cell(record, 3)
					brand := cell(record, 2)
					row.Description = strings.TrimSpace(fmt.Sprintf("Masa patrón clase %s %s", class, brand))
					row.Traceability = cell(record, 13)
					break
				}
			}
		}
		rows = append(rows, row)
	}
	return rows
}

// observationsText arma las observaciones: texto del perfil (o del bloque) y
// las cláusulas fijas del laboratorio.
func observationsText(custom string) []string {
	lines := make([]string, 0, len(observationsFixed)+1)
	if strings.TrimSpace(custom) != "" {
		lines = append(lines, strings.TrimSpace(custom))
	}
	return append(lines, observationsFixed...)
}
