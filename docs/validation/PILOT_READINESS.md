# Preparación del piloto — estado de cierre

**Fecha:** 23 de diciembre de 2026 · actualizado tras la fase 4 (estabilización)

## Añadido por la fase 4

- Sesiones revocables en servidor; Monaco auto-alojado (sin CDN) con DOMPurify
  corregido; cadena de auditoría verificable (`/v1/audit/verify`) y canónica.
- Campos administrativos del certificado (cliente, número provisional,
  detalles del instrumento) capturados en la sesión e impresos.
- Entorno de demostración reproducible e idempotente (`scripts/demo-seed.py`)
  y recorrido de 16 pasos verificado por Playwright (`demo-journey.spec.ts`).
- Respaldo/restauración y reinicio de servicios verificados.
- Regresión matemática contra el Excel recalculado: 0 diferencias.

## Criterios de cierre (§14 de la fase 3)

| Criterio | Estado |
|---|---|
| Procesamiento matemático integral | ✅ 495 variables, 14 bloques, sin entradas artificiales |
| Comparaciones reproducibles contra Excel | ✅ 14 casos, pipeline automatizado con Microsoft Excel real |
| Configuración de métodos sin código | ✅ diseñador visual, editor con prueba de fórmulas, formularios, certificados (E2E escenarios 1 y 5) |
| Captura móvil funcional | ✅ E2E en viewport Pixel 7 (no sustituye a hardware real) |
| Trazabilidad matemática | ✅ traza por ejecución; exportación con coordenadas originales |
| Auditoría por usuario | ✅ identidad de sesión, antes/después, cadena con advisory lock, atómica con la mutación |
| Cinco perfiles de certificado | ✅ configurados y versionados (admin. pendiente, ver CERTIFICATE_VALIDATION) |
| Descarga de PDF desde el navegador | ✅ generación en servidor + descarga con hash verificado |
| Versionamiento | ✅ clonado atómico (incluye perfiles), versiones aprobadas inmutables |
| Pruebas E2E reales | ✅ 15/15 (3 navegadores/viewports) |
| Seguridad verificada para el alcance probado | ✅ con 4 hallazgos abiertos documentados (SECURITY_AUDIT) |
| Rendimiento medido | ✅ PERFORMANCE_REPORT |

## Clasificación honesta del estado

- **Preparado para demostración: SÍ.** Todo el flujo del piloto funciona
  desde la web con datos sintéticos.
- **Preparado para revisión metrológica: SÍ, con salvedades.** El paquete de
  evidencia (golden master + recálculos de Excel + discrepancias) está listo
  para que el responsable metrológico de Metrocal lo examine. Salvedades: las
  4 discrepancias del libro esperan decisión; los campos administrativos del
  certificado esperan su modelo; las ~15 preguntas metrológicas de la fase 1
  siguen abiertas.
- **Validado metrológicamente: NO.** La coincidencia numérica con Excel al
  límite de su extracción NO es validación: los criterios de aceptación y las
  tolerancias deben autorizarlos Metrocal.
- **Autorizado para producción: NO.** Requiere la validación anterior, más la
  revocación de sesiones, la actualización de dependencias señaladas y datos
  reales bajo el procedimiento de Metrocal.
