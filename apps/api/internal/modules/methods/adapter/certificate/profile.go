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
	Blocks     []RenderedBlock
}

// RenderedBlock es un bloque de presentacion ya evaluado.
type RenderedBlock struct {
	Type   string
	Title  string
	Text   string
	Rows   []Row
	Points []PointRow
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

	for _, block := range profile.Blocks {
		if !visible(run, block) {
			continue
		}
		rendered := RenderedBlock{Type: block.Type, Title: block.Title, Text: block.Text}
		switch block.Type {
		case "variables", "lab_info", "instrument":
			for _, field := range block.Fields {
				var row Row
				if value, found := lookup(run, field.Variable); found {
					text, state := formatValue(value, field.Decimals)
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
		case "results_table":
			rendered.Rows, _ = rows(run.Results, units)
		case "points_table":
			rendered.Points = pointRows(run.Intermediate)
		case "header", "text", "note", "footer":
			// Solo titulo y texto.
		default:
			rendered.Type = "text"
			rendered.Text = fmt.Sprintf("(bloque de tipo desconocido: %q)", block.Type)
		}
		data.Blocks = append(data.Blocks, rendered)
	}
	if session != nil {
		_ = session
	}
	return data
}

var profileTemplate = template.Must(template.New("certificate-profile").Parse(`<!doctype html>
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
  th, td { text-align: left; padding: 5px 6px; border-bottom: 1px solid #e2e8f0; font-size: 10pt; }
  th { color: #475569; font-weight: 600; font-size: 9pt; text-transform: uppercase; }
  td.value { font-variant-numeric: tabular-nums; font-family: ui-monospace, monospace; }
  .note { background: #fef3c7; border: 1px solid #fcd34d; padding: 8px 10px; border-radius: 5px; font-size: 9.5pt; margin-top: 8px; }
  footer { margin-top: 22px; color: #64748b; font-size: 8.5pt; border-top: 1px solid #cbd5e1; padding-top: 6px; }
</style>
</head>
<body>
  <div class="banner">
    <strong>{{.Banner}}</strong>
    <span>{{.Warning}}</span>
  </div>

  <h1>{{if .Title}}{{.Title}}{{else}}{{.MethodCode}}{{end}}</h1>
  <p class="meta">
    {{.MethodCode}} · versión <strong>{{.Version}}</strong> ·
    ejecución <strong>{{.RunID}}</strong> · {{.ExecutedAt}} ·
    motor {{.Engine}} · estado: {{.Status}}
  </p>

  {{range .Blocks}}
    {{if eq .Type "note"}}
      <div class="note">{{if .Title}}<strong>{{.Title}}.</strong> {{end}}{{.Text}}</div>
    {{else if eq .Type "footer"}}
      <footer>{{.Text}}</footer>
    {{else}}
      {{if .Title}}<h2>{{.Title}}</h2>{{end}}
      {{if .Text}}<p>{{.Text}}</p>{{end}}
      {{if .Rows}}
      <table>
        <thead><tr><th>Concepto</th><th>Valor</th><th>Unidad</th><th>Estado</th></tr></thead>
        <tbody>
        {{range .Rows}}
          <tr>
            <td>{{.Variable}}</td>
            <td class="value">{{.Value}}</td>
            <td>{{if .Unit}}{{.Unit}}{{else}}—{{end}}</td>
            <td>{{.State}}</td>
          </tr>
        {{end}}
        </tbody>
      </table>
      {{end}}
      {{if .Points}}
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
      {{end}}
    {{end}}
  {{end}}

  <footer>
    {{.Banner}} · {{.Warning}}<br>
    Documento generado automáticamente por la plataforma Metrocal a partir de la
    ejecución {{.RunID}} con un perfil de certificado configurado. Ningún método
    está validado ni aprobado: este documento no sustituye a un certificado.
  </footer>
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
