# Autoría de métodos sin fórmulas

**Fecha:** 23 de diciembre de 2026 · **Decisión:** ADR 0014.

La revisión del dominio dejó dos niveles de edición pendientes para que un
usuario no experto pueda operar la configuración sin tocar el DSL.

## Nivel datos: editar lo que es dato, no fórmula

El 90 % de las ediciones reales de un método son datos: el catálogo de masas
patrón, coeficientes CMC, tolerancias, textos. Nada de eso debe pasar por el
editor de fórmulas.

### Editor de tablas de referencia (`/tables/:versión`)

- Edita las `reference_tables` de una versión **borrador** como una rejilla de
  datos: modificar celdas, añadir y quitar filas.
- Columnas con **etiqueta semántica** (capa de presentación): los nombres del
  motor (`c1..c19`) no cambian jamás — las fórmulas los referencian.
- Regla dura heredada del motor: **celda vacía = ausente, nunca cero**.
- **Avisos de consistencia, nunca autocorrección**: el catálogo de masas trae
  columnas que el libro original declara calculadas (p. ej. «Deriva
  Dmax=4/3·mpe», «u(δmD)=D/√3»). El editor comprueba esas relaciones
  documentadas y **avisa** si una celda no las cumple; no corrige, porque
  corregir en silencio está prohibido y la celda podría ser legítimamente
  distinta (certificado del patrón).
- Guardado por `PUT /v1/versions/{id}/reference-tables` (reemplazo íntegro,
  auditado, solo en estados editables).

### Parámetros del método (`/parameters/:versión`)

- Lista las variables de **rol constante** agrupadas por subproceso, con su
  nombre semántico y unidad; edita **solo el valor**, preservando fórmula,
  procedencia y el resto de campos vía el upsert existente.
- Cubre los coeficientes CMC (`c_cmc_*`) sin exponer una sola fórmula.

## Nivel estructura: plantillas de subproceso (ADR 0014)

- **Extraer** (`POST /v1/templates`): desde la vista de subprocesos, guardar
  un subproceso como plantilla. El servidor congela variables, bloques y
  tablas seleccionadas, y declara como `inputs` las dependencias externas.
- **Catálogo** (`GET /v1/templates`): biblioteca de la instalación, con origen
  (método/versión/etiqueta), recuento y entradas requeridas.
- **Aplicar** (`POST /v1/versions/{id}/apply-template`): inserta la plantilla
  en una versión borrador. Conflictos de nombre → rechazo con detalle.
  Entradas requeridas ausentes → se crean como variables de entrada. Todo lo
  insertado queda `pending_approval` y debe validarse contra el motor.

### Contrato de la plantilla

```json
{
  "name": "densidad-del-aire",
  "title": "Densidad del aire (CIPM aprox.)",
  "description": "…",
  "origin_version_id": "uuid", "origin_label": "fase2c-v1",
  "origin_method_code": "NI-MCIT-B-01",
  "inputs":   [{"key": "...", "block_name": "", "data_type": "number", "unit": "°C", "description": "…"}],
  "variables": [ /* domain.Variable, textuales */ ],
  "blocks":    [ /* domain.Block */ ],
  "reference_tables": [ /* domain.ReferenceTable */ ]
}
```

## Qué sigue sin interfaz (deliberadamente)

- Aprobar una plantilla como «canónica de Metrocal»: existe el campo de
  estado, pero la aprobación es un acto de Metrocal, no de la plataforma.
- Editar fórmulas dentro de una plantilla: una plantilla es una instantánea;
  para cambiarla, se cambia el método de origen y se vuelve a extraer.
