# Golden master — casos de referencia

**Fecha:** 23 de diciembre de 2026 · 14 casos sintéticos (NO son
calibraciones metrológicas aprobadas).

Cada caso conserva: identificador, hash de la fuente, entradas, resultados
esperados (recalculados por Microsoft Excel 16.108.3, con evidencia de
versión e instante), resultados obtenidos (exportación del motor con
variables, celdas originales, unidades, versión del método y del motor) y la
comparación celda a celda.

| Caso | Cubre |
|---|---|
| 01 base 3 puntos (g) | flujo completo, k>20 |
| 02 un punto | cantidad mínima |
| 03 diez puntos | cantidad máxima (expone el defecto DISTINCT del libro) |
| 04 unidad kg | conversiones kg |
| 05 composición múltiple | varias masas por punto (sumas y σ) |
| 06 ambiente extremo | densidad del aire y empuje |
| 07 repetibilidad dispersa | rama k por tabla (ν_eff ≤ 20, k=2.87) |
| 08 convección activa | corrección por convección (ΔT=5) |
| 09 límite CMC inferior | frontera J6+5 |
| 10 excentricidad marcada | contribución de excentricidad dominante |
| 11 unidad lb | conversiones 453.592 / 2.20462 |
| 12 valores ausentes | "" en Excel ≡ ausente en el motor, a mitad de cuadrícula |
| 13 ceros medidos | cero capturado ≠ ausente |
| 14 código inexistente | propagación de errores (#N/A ≡ no_aplicable) |

Resultado: ver `EXCEL_EQUIVALENCE_REPORT.md`. Los perfiles de certificado se
validan en `CERTIFICATE_VALIDATION.md`. Reproducción:

1. `metrocal-re import-chain` + `scripts/load-method.py` (configuración).
2. Ejecutar los casos (scripts en `validation-cases/INDICE.json`).
3. `excel_reference.recalculate_case` por caso (exige Microsoft Excel local).
4. `python3 -m metrocal_re.pipeline.compare_runs`.

Ubicación (confidencial, no versionada):
`tools/reverse-engineering/outputs/NI-MCIT-B-01/validation-cases/`.
