# Informe de equivalencia contra Microsoft Excel

**Fecha:** 23 de diciembre de 2026 · **Fase 3**

## Sistema de referencia

- **Microsoft Excel 16.108.3** (macOS, entorno local autorizado), automatizado
  con AppleScript: nunca LibreOffice, nunca valores en caché, nunca el propio
  motor.
- Fuente: el libro original, hash SHA-256
  `e01ea0…f76a18` verificado antes de cada caso; se trabaja sobre **copias**
  que se cierran **sin guardar**.
- Pipeline reproducible: `metrocal_re/pipeline/excel_reference.py` escribe las
  entradas del caso en sus coordenadas originales, fuerza el recálculo y lee
  4 426 celdas por caso (más un pase de precisión completa de 15 cifras
  significativas vía `=TEXT(...)`, el máximo que Excel puede emitir).

## Resultado

**14 casos recalculados y comparados** (`compare_runs.py`):

| Resultado | Casos |
|---|---|
| **Cero diferencias** | **13 de 14** |
| Divergencia explicada por defecto del libro | 1 (caso de 10 puntos) |

Por caso: ~380-530 coincidencias numéricas (15 cifras en la cadena de
resultados: contribuciones, u combinada, ν_eff, k, U expandida, CMC, tablas
por punto; 12 cifras en la lectura general), más coincidencias de texto,
vacíos y estados.

Clasificaciones auxiliares (documentadas, no son diferencias):

- `configuracion_equivalente` (9/caso): coeficientes CMC vacíos en el libro,
  constante 0 en la plataforma — la semántica de Excel (vacío = 0 en
  aritmética) está reproducida y las curvas L calculadas **coinciden**.
- `coincidencia_limite_serializacion` (1-5/caso): empates en el último dígito
  de la lectura de ~12 cifras (rel ≤ 1e-11).
- `coincidencia_ulp` (5 observaciones en total): ν_eff difiere en el último
  bit binario (rel ≤ 3e-15) por orden de evaluación en cocientes de potencias
  cuartas; **k coincide siempre** — sin efecto en resultados.

## El caso divergente

`caso-03-diez-puntos`: 10 diferencias, **una única causa raíz**: la lista de
códigos DISTINCT del libro (`LOOKUP(2,1/(COUNTIF…))`) **pierde el código del
punto 8** con 10 puntos en uso → el propio Excel deja vacía la contribución de
empuje de ese punto (σ_b8 = 0). La plataforma, que recibe los códigos como
entrada explícita, sí la calcula. Detalle en `NUMERICAL_DISCREPANCIES.md`.

## Límites de esta afirmación

- La coincidencia es **al límite de extracción de Excel (15 cifras
  significativas)**: Excel no puede emitir más. No es una comparación
  bit a bit.
- Las tolerancias usadas son **diagnósticas**; no son tolerancias
  metrológicas aprobadas.
- **Esto NO constituye equivalencia metrológica declarada**: los criterios de
  aceptación los debe autorizar Metrocal (ver `PILOT_READINESS.md`).

Artefactos (confidenciales, no versionados):
`tools/reverse-engineering/outputs/NI-MCIT-B-01/{excel-reference,comparison}/`.
