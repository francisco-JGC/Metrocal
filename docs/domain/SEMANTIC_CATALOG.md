# Catálogo semántico de variables — resumen

**Fecha:** 23 de diciembre de 2026. El catálogo completo (495 variables con
nombre, descripción metrológica, unidad, subproceso, tipo, fórmula,
dependencias, estado y referencia de Excel) es confidencial:
`tools/reverse-engineering/outputs/NI-MCIT-B-01/semantic-catalog.json`.
La web lo muestra en la vista **Subprocesos** de cada versión.

## Distribución por subproceso

| Subproceso | Variables | Entradas del técnico |
|---|---:|---|
| Identificación y configuración | 6 | unidad, resolución, ΔT convección, puntos |
| Condiciones ambientales | 9 | 6 lecturas (T/HR/P inicial y final) |
| Patrones y composición de masas | 120 | códigos de patrón por punto |
| Densidad del aire y empuje | 21 | — (códigos en uso) |
| Linealidad | 5 | indicación y sin carga por fila |
| Repetibilidad | 5 | 5 mediciones |
| Excentricidad | 8 | 5 posiciones |
| Presupuesto de incertidumbre | 92 | — |
| Cobertura (ν_eff y k) | 43 | — |
| Resultados por punto | 66 | — |
| CMC | 53 | — |
| Certificado (2ª tabla y decimales) | 67 | unidad de la 2ª tabla |

## Estado de validación

- **0 significados inventados.** Toda la semántica procede de las fórmulas del
  libro, la documentación de ingeniería inversa y la validación contra Excel.
- **13 variables marcadas «significado pendiente de confirmar»** con Metrocal:
  la familia del segundo término de resolución (divisor √48: `E5`, `H13..Q13`)
  y dos intermedias del cálculo de empuje (columnas AE y AJ del original).
  La web las señala con una insignia.
- Todo lo demás está «pendiente de aprobación de Metrocal» (la regla se
  entiende; falta la aprobación formal).

Fuente única: `tools/.../pipeline/semantics.py` — alimenta las descripciones
de la configuración, el módulo TS de la web y este catálogo.
