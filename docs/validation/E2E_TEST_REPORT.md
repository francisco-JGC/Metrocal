# Informe de pruebas E2E con navegador real

**Fecha:** 23 de diciembre de 2026 · Playwright contra el entorno completo
(gateway, web, API, motor Rust, PostgreSQL, servicio PDF). Nada simulado.

## Resultado: 15/15 en verde

| Escenario | Chromium escritorio | Chromium móvil (Pixel 7) | WebKit escritorio |
|---|---|---|---|
| 1 Metrólogo (clonar, grafo, fórmula+prueba, variable, bloque, formulario) | ✅ | ✅ | ✅ |
| 2 Técnico (captura, borrador recuperado tras recarga, procesar, resultados) | ✅ | ✅ | ✅ |
| 3 Auditor (bitácora, inspección, 403 al escribir, sin acciones de edición) | ✅ | ✅ | ✅ |
| 4 Certificados (perfil, previsualizar, PDF servidor, descarga `%PDF-`, marca borrador) | ✅ | ✅ | ✅ |
| 5 Método genérico (método sintético desde la interfaz: bloque, fórmulas, formulario, proceso, certificado) | ✅ | ✅ | ✅ |

- El escenario del auditor ejercita el **formulario real de login**; el resto
  usa `storageState` pregenerado para respetar el límite de tasa del login
  (que es deliberado y también quedó verificado: devuelve 503 al excederse).
- Un viewport móvil **no** equivale a un dispositivo físico real; esa prueba
  queda pendiente de hardware.
- Ejecutar: `cd apps/web && npx playwright test` (usa las cuentas demo
  locales; exige el entorno levantado y `fase2c-v1` cargada).

Hallazgos corregidos gracias a estas pruebas: el texto obligatorio del
certificado no coincidía literalmente con el exigido; el guardia de sesión
confundía un 429 transitorio con "sin sesión"; la lista de secciones no
mostraba la clave.
