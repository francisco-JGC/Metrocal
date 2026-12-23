// Package certificate genera el documento preliminar de una ejecución.
//
// Produce HTML que Chromium convierte en PDF. Lleva siempre, de forma
// visible, la advertencia de que no es un certificado oficial: ningún método
// está aprobado todavía.
package certificate

import (
	"fmt"
	"html/template"
	"io"
	"sort"
	"strings"

	"github.com/metrocal/platform/apps/api/internal/modules/methods/domain"
)

// Aviso que debe aparecer en todo documento generado.
const (
	DraftBanner  = "BORRADOR — RESULTADOS NO VALIDADOS"
	DraftWarning = "SIN VALIDEZ OFICIAL COMO CERTIFICADO DE CALIBRACIÓN"
)

// Row es una fila de la tabla de resultados.
type Row struct {
	Variable string
	Value    string
	Unit     string
	State    string
}

// PointRow es una fila de resultados por punto de calibración (perfil del
// método NI-MCIT-B-01: zona de resultados T..Y del original).
type PointRow struct {
	Index       int
	Mass        string
	Indication  string
	Error       string
	CoverageK   string
	Uncertainty string
	CMC         string
}

// Data reúne lo que se imprime.
type Data struct {
	Banner      string
	Warning     string
	MethodCode  string
	Version     string
	RunID       string
	ExecutedAt  string
	Engine      string
	Core        string
	Functions   string
	Reference   string
	Instrument  string
	Technician  string
	Results     []Row
	Points      []PointRow
	Inputs      []Row
	Provisional []string
	Warnings    []string
	Incomplete  []string
	Status      string
}

// describe traduce un valor del motor a texto, sin inventar ceros.
func describe(value domain.EngineValue) (string, string) {
	switch value.Kind {
	case "number":
		return fmt.Sprint(value.Value), "calculado"
	case "text":
		return fmt.Sprint(value.Value), "texto"
	case "boolean":
		if value.Value == true {
			return "verdadero", "calculado"
		}
		return "falso", "calculado"
	case "missing":
		return "—", "dato ausente"
	case "not_applicable":
		return "—", "no aplicable"
	default:
		return "—", value.Kind
	}
}

func rows(values map[string]domain.EngineValue, units map[string]string) ([]Row, []string) {
	keys := make([]string, 0, len(values))
	for key := range values {
		keys = append(keys, key)
	}
	sort.Strings(keys)

	result := make([]Row, 0, len(keys))
	incomplete := make([]string, 0)
	for _, key := range keys {
		text, state := describe(values[key])
		result = append(result, Row{Variable: key, Value: text, Unit: units[key], State: state})
		if state == "dato ausente" || state == "no aplicable" {
			incomplete = append(incomplete, key)
		}
	}
	return result, incomplete
}

// Build arma los datos del documento a partir de la ejecución persistida.
func Build(run domain.Run, definition domain.Definition, session *domain.Session) Data {
	units := map[string]string{}
	for _, variable := range definition.Variables {
		units[variable.Key] = variable.Unit
	}

	results, incompleteResults := rows(run.Results, units)
	inputs, _ := rows(run.Inputs, units)
	points := pointRows(run.Intermediate)

	messages := make([]string, 0, len(run.Warnings))
	for _, warning := range run.Warnings {
		messages = append(messages, fmt.Sprintf("%s · %s — %s",
			warning["code"], warning["context"], warning["message"]))
	}

	data := Data{
		Banner:      DraftBanner,
		Warning:     DraftWarning,
		MethodCode:  definition.Method.Code,
		Version:     definition.Version.Label,
		RunID:       run.ID,
		ExecutedAt:  run.CreatedAt.Format("2006-01-02 15:04:05 MST"),
		Engine:      run.EngineVersion,
		Core:        run.CoreVersion,
		Functions:   run.FunctionsVersion,
		Results:     results,
		Points:      points,
		Inputs:      inputs,
		Provisional: run.Provisional,
		Warnings:    messages,
		Incomplete:  incompleteResults,
		Status:      run.Status,
	}
	if session != nil {
		data.Reference = session.Reference
		data.Instrument = session.InstrumentCode
		data.Technician = session.Technician
	}
	return data
}

// pointRows extrae la tabla de resultados por punto cuando la versión del
// método la define (filas 21-31 de la zona de resultados importada). Una fila
// sin indicación corresponde a un punto no usado y no se imprime.
func pointRows(values map[string]domain.EngineValue) []PointRow {
	return pointRowsFormatted(values, 21, 31, nil, nil)
}

// pointRowsFormatted extrae la tabla por punto con formato de presentacion.
//
// `first/last` eligen la tabla (21-31 principal, 36-46 secundaria del
// original). Los decimales son SOLO de presentacion: nil conserva el valor
// sin redondear. El factor k no se reformatea: se imprime tal cual.
func pointRowsFormatted(
	values map[string]domain.EngineValue,
	first, last int,
	valueDecimals, uncertaintyDecimals *int32,
) []PointRow {
	cell := func(letter string, row int, decimals *int32) string {
		value, found := values[fmt.Sprintf("c_ku_e_%s%d", letter, row)]
		if !found {
			return ""
		}
		text, _ := formatValue(value, decimals)
		return text
	}
	points := make([]PointRow, 0, last-first+1)
	for row := first; row <= last; row++ {
		indication := cell("u", row, valueDecimals)
		if indication == "" || indication == "—" {
			continue
		}
		points = append(points, PointRow{
			Index:       row - first + 1,
			Mass:        cell("t", row, valueDecimals),
			Indication:  indication,
			Error:       cell("v", row, valueDecimals),
			CoverageK:   cell("w", row, nil),
			Uncertainty: cell("x", row, uncertaintyDecimals),
			CMC:         cell("y", row, uncertaintyDecimals),
		})
	}
	return points
}

var documentTemplate = template.Must(template.New("certificate").Parse(`<!doctype html>
<html lang="es">
<head>
<meta charset="utf-8">
<title>Borrador {{.MethodCode}} · {{.RunID}}</title>
<style>
  @page { size: A4; margin: 18mm 16mm; }
  body { font-family: -apple-system, "Segoe UI", Roboto, sans-serif; color: #0f172a; font-size: 11pt; }
  .banner { background: #b91c1c; color: #fff; padding: 10px 14px; border-radius: 6px; margin-bottom: 4px; }
  .banner strong { display: block; font-size: 13pt; letter-spacing: .04em; }
  .banner span { font-size: 10pt; }
  h1 { font-size: 15pt; margin: 18px 0 2px; }
  h2 { font-size: 11pt; margin: 18px 0 6px; border-bottom: 1px solid #cbd5e1; padding-bottom: 3px; }
  .meta { color: #475569; font-size: 9.5pt; }
  table { width: 100%; border-collapse: collapse; margin-top: 6px; }
  /* Paginacion: no cortar filas ni notas entre paginas; repetir encabezados. */
  tr, .note { break-inside: avoid; }
  thead { display: table-header-group; }
  h2 { break-after: avoid; }
  th, td { text-align: left; padding: 5px 6px; border-bottom: 1px solid #e2e8f0; font-size: 10pt; }
  th { color: #475569; font-weight: 600; font-size: 9pt; text-transform: uppercase; }
  td.value { font-variant-numeric: tabular-nums; font-family: ui-monospace, monospace; }
  .flag { color: #b45309; font-size: 9.5pt; }
  .note { background: #fef3c7; border: 1px solid #fcd34d; padding: 8px 10px; border-radius: 5px; font-size: 9.5pt; margin-top: 8px; }
  footer { margin-top: 22px; color: #64748b; font-size: 8.5pt; border-top: 1px solid #cbd5e1; padding-top: 6px; }
</style>
</head>
<body>
  <div class="banner">
    <strong>{{.Banner}}</strong>
    <span>{{.Warning}}</span>
  </div>

  <h1>{{.MethodCode}}</h1>
  <p class="meta">
    Versión del método <strong>{{.Version}}</strong> ·
    ejecución <strong>{{.RunID}}</strong> ·
    {{.ExecutedAt}}<br>
    Motor {{.Engine}} · núcleo {{.Core}} · catálogo de funciones {{.Functions}} ·
    estado de la ejecución: {{.Status}}
  </p>

  {{if .Reference}}
  <h2>Identificación</h2>
  <table>
    <tr><th>Referencia</th><td>{{.Reference}}</td></tr>
    <tr><th>Instrumento</th><td>{{.Instrument}}</td></tr>
    <tr><th>Técnico</th><td>{{.Technician}}</td></tr>
  </table>
  {{end}}

  <h2>Resultados</h2>
  {{if .Results}}
  <table>
    <thead><tr><th>Variable</th><th>Valor</th><th>Unidad</th><th>Estado</th></tr></thead>
    <tbody>
    {{range .Results}}
      <tr>
        <td>{{.Variable}}</td>
        <td class="value">{{.Value}}</td>
        <td>{{if .Unit}}{{.Unit}}{{else}}—{{end}}</td>
        <td>{{.State}}</td>
      </tr>
    {{end}}
    </tbody>
  </table>
  {{else}}
  <p class="flag">La ejecución no produjo resultados publicables.</p>
  {{end}}

  {{if .Points}}
  <h2>Resultados por punto de calibración</h2>
  <table>
    <thead><tr><th>Fila</th><th>Masa convencional</th><th>Indicación corregida</th>
      <th>Error</th><th>k</th><th>U expandida</th><th>CMC</th></tr></thead>
    <tbody>
    {{range .Points}}
      <tr>
        <td>{{.Index}}</td>
        <td class="value">{{.Mass}}</td>
        <td class="value">{{.Indication}}</td>
        <td class="value">{{.Error}}</td>
        <td class="value">{{.CoverageK}}</td>
        <td class="value">{{.Uncertainty}}</td>
        <td class="value">{{.CMC}}</td>
      </tr>
    {{end}}
    </tbody>
  </table>
  <p class="flag">La fila 1 es el punto cero. Valores sin redondear, provisionales.</p>
  {{end}}

  {{if .Incomplete}}
  <div class="note">
    <strong>Resultados incompletos.</strong> Las siguientes variables no tienen
    valor calculado: {{range $i, $v := .Incomplete}}{{if $i}}, {{end}}{{$v}}{{end}}.
    No se han sustituido por cero.
  </div>
  {{end}}

  {{if .Provisional}}
  <div class="note">
    <strong>Resultados provisionales.</strong> Dependen de reglas pendientes de
    aprobación metrológica: {{range $i, $v := .Provisional}}{{if $i}}, {{end}}{{$v}}{{end}}.
  </div>
  {{end}}

  <h2>Datos de entrada</h2>
  <table>
    <thead><tr><th>Variable</th><th>Valor</th><th>Unidad</th><th>Estado</th></tr></thead>
    <tbody>
    {{range .Inputs}}
      <tr>
        <td>{{.Variable}}</td>
        <td class="value">{{.Value}}</td>
        <td>{{if .Unit}}{{.Unit}}{{else}}—{{end}}</td>
        <td>{{.State}}</td>
      </tr>
    {{end}}
    </tbody>
  </table>

  {{if .Warnings}}
  <h2>Advertencias del cálculo</h2>
  <ul>{{range .Warnings}}<li>{{.}}</li>{{end}}</ul>
  {{end}}

  <footer>
    {{.Banner}} · {{.Warning}}<br>
    Documento generado automáticamente por la plataforma Metrocal a partir de la
    ejecución {{.RunID}}. Ningún método de calibración ha sido validado ni
    aprobado, por lo que este documento no sustituye a un certificado emitido
    por el laboratorio.
  </footer>
</body>
</html>`))

// Render escribe el documento HTML.
func Render(writer io.Writer, data Data) error {
	if err := documentTemplate.Execute(writer, data); err != nil {
		return fmt.Errorf("no fue posible generar el documento: %w", err)
	}
	return nil
}

// RenderString devuelve el documento como texto.
func RenderString(data Data) (string, error) {
	var builder strings.Builder
	if err := Render(&builder, data); err != nil {
		return "", err
	}
	return builder.String(), nil
}
