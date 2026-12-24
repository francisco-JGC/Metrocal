// Renderizado de certificados dirigido por un perfil configurado.
//
// El perfil es configuracion versionada (bloques ordenados con vinculos a
// variables de la ejecucion); este archivo lo interpreta sobre una ejecucion
// persistida. La marca de BORRADOR se imprime siempre: no es configurable.

package certificate

import (
	"fmt"
	"html/template"
	"strconv"
	"strings"

	"github.com/metrocal/platform/apps/api/internal/modules/methods/domain"
)

// ProfileData es el documento ya resuelto para la plantilla de perfil.
type ProfileData struct {
	Banner     string
	Warning    string
	Title      string
	MethodCode string
	Version    string
	RunID      string
	ExecutedAt string
	Engine     string
	Status     string
	Accredited bool
	// Identificación del certificado (número asignado o provisional): el
	// original la imprime al pie de la primera página; aquí, en el pie
	// repetido de todas.
	CertificateID string
	Blocks        []RenderedBlock
}

// RenderedBlock es un bloque de presentacion ya evaluado.
type RenderedBlock struct {
	Type       string
	Title      string
	Text       string
	Rows       []Row
	Points     []PointRow
	Pairs      []Pair
	Results    *ResultsTable
	Patterns   []PatternRow
	Lines      []string
	Paragraphs []string
}

func textOrDash(value string) string {
	if strings.TrimSpace(value) == "" {
		return "—"
	}
	return value
}

// resolutionDecimals reproduce la regla `decim` del original (kU(E)!G4):
// numero de decimales de la resolucion d del instrumento tal como se
// escribe en decimal. Es una regla de PRESENTACION, nunca de calculo.
func resolutionDecimals(run domain.Run) int32 {
	value, found := run.Inputs["c_calibracion_c16"]
	if !found || value.Kind != "number" {
		return 0
	}
	resolution, ok := value.Value.(float64)
	if !ok || resolution <= 0 {
		return 0
	}
	text := strconv.FormatFloat(resolution, 'f', -1, 64)
	if _, decimals, found := strings.Cut(text, "."); found {
		return int32(len(decimals))
	}
	return 0
}

// fieldDecimals resuelve los decimales efectivos de un campo del perfil.
func fieldDecimals(field domain.CertificateField, decim int32) *int32 {
	if field.DecimalsFrom == "decim" {
		effective := decim + field.DecimalsOffset
		if effective < 0 {
			effective = 0
		}
		return &effective
	}
	return field.Decimals
}

// formatValue aplica el formato de presentacion declarado en el perfil.
//
// El redondeo es SOLO de presentacion: el valor persistido de la ejecucion
// no se modifica y sigue disponible sin redondear en la traza.
func formatValue(value domain.EngineValue, decimals *int32) (string, string) {
	if value.Kind == "number" && decimals != nil {
		if number, ok := value.Value.(float64); ok {
			return strconv.FormatFloat(number, 'f', int(*decimals), 64), "calculado"
		}
	}
	return describe(value)
}

// lookup busca un valor primero en resultados y despues en intermedios.
func lookup(run domain.Run, key string) (domain.EngineValue, bool) {
	if value, found := run.Results[key]; found {
		return value, true
	}
	if value, found := run.Intermediate[key]; found {
		return value, true
	}
	if value, found := run.Inputs[key]; found {
		return value, true
	}
	return domain.EngineValue{}, false
}

// visible evalua la condicion de visibilidad declarada del bloque.
func visible(run domain.Run, block domain.CertificateBlock) bool {
	if block.VisibleIfVariable == "" {
		return true
	}
	value, found := lookup(run, block.VisibleIfVariable)
	if !found {
		return false
	}
	text, _ := describe(value)
	return strings.TrimSpace(text) == strings.TrimSpace(block.VisibleIfEquals)
}

// BuildProfile interpreta el perfil sobre la ejecucion persistida.
func BuildProfile(
	run domain.Run,
	definition domain.Definition,
	session *domain.Session,
	profile domain.CertificateProfile,
	nextCalibrations map[string]string,
) ProfileData {
	units := map[string]string{}
	for _, variable := range definition.Variables {
		units[variable.Key] = variable.Unit
	}

	data := ProfileData{
		Banner:     DraftBanner,
		Warning:    DraftWarning,
		Title:      profile.Title,
		MethodCode: definition.Method.Code,
		Version:    definition.Version.Label,
		RunID:      run.ID,
		ExecutedAt: run.CreatedAt.Format("2006-01-02 15:04:05 MST"),
		Engine:     run.EngineVersion,
		Status:     run.Status,
	}
	// Nota de acreditación del pie: aparece solo si en la captura se marcó
	// «¿Equipo acreditado?» — es el `creditable` del sistema en producción,
	// que cambia la nota del pie y nunca la hoja del certificado.
	if session != nil && session.Details["Acreditado"] == "Sí" {
		data.Accredited = true
	}
	data.CertificateID = "PROVISIONAL-" + run.ID[:8]
	if session != nil && session.CertificateNumber != "" {
		data.CertificateID = session.CertificateNumber
	}

	decim := resolutionDecimals(run)
	for _, block := range profile.Blocks {
		if !visible(run, block) {
			continue
		}
		// Regla del sistema en producción: la tabla en la segunda unidad solo
		// se imprime si en la captura se pidió «Mostrar tabla de conversión»
		// (c_ku_e_w34 no vacía). Sin esa elección, el bloque no existe.
		if block.Rows == "secundaria" && strings.TrimSpace(textOf(lookup(run, "c_ku_e_w34"))) == "" {
			continue
		}
		rendered := RenderedBlock{Type: block.Type, Title: block.Title, Text: block.Text}
		switch block.Type {
		case "variables", "lab_info", "instrument":
			for _, field := range block.Fields {
				var row Row
				if value, found := lookup(run, field.Variable); found {
					text, state := formatValue(value, fieldDecimals(field, decim))
					unit := field.Unit
					if unit == "" {
						unit = units[field.Variable]
					}
					row = Row{Variable: field.Label, Value: text, Unit: unit, State: state}
				} else {
					row = Row{Variable: field.Label, Value: "—", State: "sin valor en la ejecucion"}
				}
				rendered.Rows = append(rendered.Rows, row)
			}
		case "session_info":
			// Datos administrativos de la calibracion: proceden de la sesion
			// capturada, jamas se inventan. Sin sesion, el bloque lo dice.
			if session != nil {
				number := session.CertificateNumber
				if number == "" {
					// Numeracion provisional: identificador de la ejecucion.
					// La numeracion oficial la asignara Metrocal.
					number = "PROVISIONAL-" + run.ID[:8]
				}
				rendered.Rows = []Row{
					{Variable: "Nº de certificado (provisional)", Value: number, State: "borrador"},
					{Variable: "Cliente", Value: textOrDash(session.ClientName), State: "capturado"},
					{Variable: "Dirección", Value: textOrDash(session.ClientAddress), State: "capturado"},
					{Variable: "Referencia", Value: session.Reference, State: "capturado"},
					{Variable: "Instrumento", Value: session.InstrumentCode, State: "capturado"},
					{Variable: "Técnico", Value: session.Technician, State: "capturado"},
				}
				for key, value := range session.Details {
					rendered.Rows = append(rendered.Rows,
						Row{Variable: key, Value: value, State: "capturado"})
				}
			} else {
				rendered.Text = "Ejecución de laboratorio sin sesión de calibración asociada."
			}
		case "results_table":
			rendered.Rows, _ = rows(run.Results, units)
		case "points_table":
			first, last := 21, 31
			if block.Rows == "secundaria" {
				first, last = 36, 46
			}
			var valueDecimals, uncertaintyDecimals *int32
			if block.DecimalsBase == "decim" {
				value := decim
				if block.ValueDecimalsOffset != nil {
					value += *block.ValueDecimalsOffset
				}
				uncertainty := decim
				if block.UncertaintyDecimalsOffset != nil {
					uncertainty += *block.UncertaintyDecimalsOffset
				}
				valueDecimals, uncertaintyDecimals = &value, &uncertainty
			}
			rendered.Points = pointRowsFormatted(
				run.Intermediate, first, last, valueDecimals, uncertaintyDecimals,
			)
		case "identification":
			rendered.Pairs = identificationPairs(run, session)
		case "results_real":
			table := resultsReal(run, block, decim)
			rendered.Results = &table
		case "environment":
			rendered.Lines = environmentLines(run)
		case "patterns_table":
			rendered.Patterns = patternsTable(run, definition, nextCalibrations)
		case "method_text":
			if strings.TrimSpace(rendered.Text) == "" {
				rendered.Text = methodTextDefault
			}
		case "uncertainty_text":
			if strings.TrimSpace(rendered.Text) == "" {
				rendered.Text = uncertaintyTextDefault
			}
		case "observations":
			// Las observaciones de ESTA calibración las escribe quien captura
			// (paso de cierre); el texto del perfil es solo el respaldo.
			custom := block.Text
			if session != nil && strings.TrimSpace(session.Details["Observaciones"]) != "" {
				custom = session.Details["Observaciones"]
			}
			rendered.Paragraphs = observationsText(custom)
		case "header", "text", "note", "footer":
			// Solo titulo y texto.
		default:
			rendered.Type = "text"
			rendered.Text = fmt.Sprintf("(bloque de tipo desconocido: %q)", block.Type)
		}
		data.Blocks = append(data.Blocks, rendered)
	}
	return data
}

var profileTemplate = template.Must(template.New("certificate-profile").Parse(`<!doctype html>
<html lang="es">
<head>
<meta charset="utf-8">
<meta name="pdf-margins" content="1.9in 0.4in 1in 0.4in">
<title>Borrador {{.MethodCode}} · {{.RunID}}</title>
<template id="pdf-header">
  <div style="width:100%; margin:0 0.4in; padding:8px 10px; text-align:center;
      border:2px solid #b91c1c; border-radius:6px; color:#7f1d1d;
      background:#fef2f2; font-family:Arial, sans-serif;">
    <div style="font-size:13px; font-weight:700; letter-spacing:.06em;">{{.Banner}}</div>
    <div style="font-size:9px;">{{.Warning}}</div>
    <div style="font-size:8px; color:#991b1b;">{{.MethodCode}} · versión {{.Version}} · ejecución {{.RunID}} · {{.ExecutedAt}}</div>
  </div>
</template>
<template id="pdf-footer">
  <div style="width:100%; margin:0 0.4in; font-family:Arial, sans-serif; font-size:7.5px;">
    {{if .Accredited}}
    <!-- Texto literal del pie del certificado real cuando el servicio es
         acreditado (footer.hbs de la referencia). -->
    <div style="display:flex; justify-content:space-between; gap:12px; padding:2px 0 3px;
        border-bottom:1px dashed #1f3c88; color:#1f3c88; font-size:7px; text-align:left;">
      <span>1-Certificado de calibración dentro del alcances de acreditación, con
        código Acreditation #127758</span>
      <span>2-Puntos de calibración marcados con (*), son fuera del alcance de
        acreditación.</span>
    </div>
    {{end}}
    <div style="border-top:1px solid #b91c1c; padding-top:3px; color:#7f1d1d; text-align:center;">
    <div style="display:flex; justify-content:space-between; gap:10px;">
      <span>Identificación del certificado: <b>{{.CertificateID}}</b></span>
      <span>{{.Banner}} — {{.Warning}}</span>
      <span>v3 Ap NI-MCPR-20 v1 2024-07-01</span>
    </div>
    <div>Generado por la plataforma Metrocal (motor {{.Engine}}). La emisión oficial, numeración,
      firma y sello corresponden a Metrocal. ·
      Pág. <span class="pageNumber"></span> de <span class="totalPages"></span></div>
    </div>
  </div>
</template>
<style>
  /* Formato del certificado real del laboratorio: carta, cabecera de 2 in y
     pie de 1 in repetidos. El banner de BORRADOR ocupa el lugar del
     membrete acreditado hasta que exista aprobación de Metrocal. */
  html { -webkit-print-color-adjust: exact; }
  body { font-family: Montserrat, "Segoe UI", Arial, sans-serif; color: #111;
         font-size: 10pt; margin: 0; }
  /* Banner visible en la previsualización; en el PDF lo imprime la cabecera
     repetida de cada página y aquí se oculta. */
  .screen-banner { border: 2px solid #b91c1c; border-radius: 6px; background: #fef2f2;
    color: #7f1d1d; text-align: center; padding: 8px 10px; margin-bottom: 10px; }
  .screen-banner strong { display: block; font-size: 13pt; letter-spacing: .06em; }
  .screen-banner span { font-size: 9pt; }
  @media print { .screen-banner { display: none; } }
  .identification { width: 100%; border-collapse: collapse; margin: 2px 0 10px; }
  .identification td { padding: 1.5px 4px; vertical-align: top; font-size: 10pt; border: 0; }
  .identification td.label { font-weight: 600; width: 38%; }
  .section-title { font-weight: 700; font-size: 10.5pt; margin: 14px 0 4px; }
  /* La tabla del original: caption con borde dentro de la retícula, bordes
     #dddddd y celdas centradas (b-01.hbs de la referencia). */
  .table-title { caption-side: top; text-align: center; font-size: 9.5pt; color: #111;
    border: 1px solid #dddddd; border-bottom: 0; padding: 2px 4px; }
  table.results { width: 100%; border-collapse: collapse; }
  table.results th, table.results td { border: 1px solid #dddddd; padding: 3px 5px;
    font-size: 9.5pt; text-align: center; }
  table.results th { font-weight: 600; }
  table.results th.first { width: 12%; }
  table.results th.uncertainty { width: 20%; }
  table.results td.single { vertical-align: middle; }
  td.value { font-variant-numeric: tabular-nums; }
  table.patterns { width: 100%; border-collapse: collapse; }
  table.patterns th, table.patterns td { border: 1px solid #dddddd; padding: 3px 5px;
    font-size: 9.5pt; text-align: left; }
  table.patterns th { background: #ddd; font-weight: 600; }
  /* Dos columnas como el original: temperatura a la izquierda, humedad a
     la derecha. */
  .environment { display: flex; justify-content: space-between; gap: 24px; }
  .environment p { margin: 2px 0; }
  .legal { text-align: justify; font-size: 9.5pt; margin: 2px 0; }
  .observations p { margin: 2px 0; font-size: 9.5pt; text-align: justify; }
  .meta { color: #555; font-size: 8pt; margin-top: 2px; }
  .end { margin-top: 18px; text-align: center; font-size: 9.5pt;
    border-bottom: 1px dotted #333; padding-bottom: 4px; }
  tr { break-inside: avoid; }
  thead { display: table-header-group; }
  .section-title { break-after: avoid; }
  .note { background: #fef3c7; border: 1px solid #fcd34d; padding: 6px 8px;
    border-radius: 4px; font-size: 9pt; margin-top: 8px; }
</style>
</head>
<body>
  <div class="screen-banner">
    <strong>{{.Banner}}</strong>
    <span>{{.Warning}}</span><br>
    <span>{{.MethodCode}} · versión {{.Version}} · ejecución {{.RunID}} · {{.ExecutedAt}} · motor {{.Engine}} · estado {{.Status}}</span>
  </div>

  {{if .Title}}<div class="section-title" style="font-size:12pt; text-align:center;">{{.Title}}</div>{{end}}

  {{range .Blocks}}
    {{if eq .Type "identification"}}
      <table class="identification"><tbody>
        {{range .Pairs}}<tr><td class="label">{{.Label}}:</td><td>{{.Value}}</td></tr>{{end}}
      </tbody></table>
    {{else if eq .Type "results_real"}}
      <div class="section-title">Resultados de calibración</div>
      <table class="results">
        <caption class="table-title">{{if .Title}}{{.Title}}{{else}}Tabla de resultados de calibración{{end}}{{with .Results}}{{if .Unit}} ({{.Unit}}){{end}}{{end}}</caption>
        <thead><tr>
          <th class="first">Masa de referencia</th><th>Indicación del equipo</th><th>Error</th>
          <th>Repetibilidad</th><th>Excentricidad máxima</th>
          <th class="uncertainty">Incertidumbre expandida k=2</th>
        </tr></thead>
        <tbody>
        {{with .Results}}
          {{$table := .}}
          {{range $index, $row := .Rows}}
          <tr>
            <td class="value">{{$row.Mass}}</td>
            <td class="value">{{$row.Indication}}</td>
            <td class="value">{{$row.Error}}</td>
            {{if eq $index 0}}
              <td class="value single" rowspan="{{len $table.Rows}}">{{$table.Repeatability}}</td>
              <td class="value single" rowspan="{{len $table.Rows}}">{{$table.Eccentricity}}</td>
            {{end}}
            <td class="value">{{$row.Uncertainty}}</td>
          </tr>
          {{end}}
          {{if not .Rows}}<tr><td colspan="6">Sin puntos con indicación en esta ejecución.</td></tr>{{end}}
        {{end}}
        </tbody>
      </table>
    {{else if eq .Type "environment"}}
      <div class="section-title">Condiciones ambientales</div>
      <div class="environment">
        {{range .Lines}}<p>{{.}}</p>{{end}}
        {{if not .Lines}}<p>Sin condiciones ambientales capturadas.</p>{{end}}
      </div>
    {{else if eq .Type "method_text"}}
      <div class="section-title">Método de calibración</div>
      <p class="legal">{{.Text}}</p>
    {{else if eq .Type "uncertainty_text"}}
      <div class="section-title">Incertidumbre</div>
      <p class="legal">{{.Text}}</p>
    {{else if eq .Type "patterns_table"}}
      <div class="section-title">Descripción de patrones utilizados</div>
      <table class="patterns">
        <thead><tr><th>Descripción</th><th>Código</th><th>Trazabilidad</th><th>Próx. Calibr.</th></tr></thead>
        <tbody>
        {{range .Patterns}}
          <tr><td>{{.Description}}</td><td>{{.Code}}</td><td>{{.Traceability}}</td><td>{{.Calibrated}}</td></tr>
        {{end}}
        {{if not .Patterns}}<tr><td colspan="4">Sin patrones registrados en la ejecución.</td></tr>{{end}}
        </tbody>
      </table>
    {{else if eq .Type "observations"}}
      <div class="section-title">Observaciones</div>
      <div class="observations">
        {{range .Paragraphs}}<p>{{.}}</p>{{end}}
      </div>
    {{else if eq .Type "note"}}
      <div class="note">{{if .Title}}<strong>{{.Title}}.</strong> {{end}}{{.Text}}</div>
    {{else if eq .Type "footer"}}
      <p class="meta">{{.Text}}</p>
    {{else}}
      {{if .Title}}<div class="section-title">{{.Title}}</div>{{end}}
      {{if .Text}}<p class="legal">{{.Text}}</p>{{end}}
      {{if .Rows}}
      <table class="patterns">
        <thead><tr><th>Concepto</th><th>Valor</th><th>Unidad</th><th>Estado</th></tr></thead>
        <tbody>
        {{range .Rows}}
          <tr><td>{{.Variable}}</td><td class="value">{{.Value}}</td>
            <td>{{if .Unit}}{{.Unit}}{{else}}—{{end}}</td><td>{{.State}}</td></tr>
        {{end}}
        </tbody>
      </table>
      {{end}}
      {{if .Points}}
      <table class="results">
        <thead><tr><th>Fila</th><th>Masa convencional</th><th>Indicación corregida</th>
          <th>Error</th><th>k</th><th>U expandida</th><th>CMC</th></tr></thead>
        <tbody>
        {{range .Points}}
          <tr><td>{{.Index}}</td><td class="value">{{.Mass}}</td><td class="value">{{.Indication}}</td>
            <td class="value">{{.Error}}</td><td class="value">{{.CoverageK}}</td>
            <td class="value">{{.Uncertainty}}</td><td class="value">{{.CMC}}</td></tr>
        {{end}}
        </tbody>
      </table>
      {{end}}
    {{end}}
  {{end}}

  <p class="end">Fin del documento — {{.Banner}}</p>
</body>
</html>`))

// RenderProfileString devuelve el documento del perfil como texto.
func RenderProfileString(data ProfileData) (string, error) {
	var builder strings.Builder
	if err := profileTemplate.Execute(&builder, data); err != nil {
		return "", fmt.Errorf("no fue posible generar el documento del perfil: %w", err)
	}
	return builder.String(), nil
}
