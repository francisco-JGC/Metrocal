# Informe final de pruebas — fase 4

**Fecha:** 23 de diciembre de 2026 · Todo ejecutado tras las correcciones de
esta fase (nada heredado sin repetir).

| Suite | Resultado |
|---|---|
| Lint (naming, ruff, mypy --strict, oxlint, clippy -D warnings, fmt) | ✅ exit 0 |
| Unitarias e integración: Rust 100 · Go (auth con revocación) · Python 102 · web 14 | ✅ |
| Contratos (6 esquemas, 2 ejemplos, 2 OpenAPI) | ✅ |
| Humo (10 comprobaciones; ya sin insertar eventos de auditoría) | ✅ |
| Playwright: 5 escenarios + recorrido de demostración × Chromium escritorio/móvil + WebKit | ✅ 18/18 |
| **Regresión matemática** (golden master: re-ejecución del caso base comparada contra el Excel recalculado de fase 3) | ✅ 392 coincidencias, **0 diferencias reales** |
| Concurrencia de auditoría (12 escrituras simultáneas) | ✅ 0 bifurcaciones |
| Respaldo y restauración (pg_dump/pg_restore a base nueva; conteos verificados) | ✅ |
| Reinicio completo de servicios (datos, sesiones, auditoría y humo tras reiniciar) | ✅ |
| Verificación de cadena (`GET /v1/audit/verify`) | ✅ eventos nuevos íntegros (los históricos del desarrollo, anteriores a los arreglos, quedan señalados) |

Cambios de esta fase cubiertos por regresión: revocación de sesiones
(prueba unitaria dedicada), Monaco auto-alojado (E2E del editor), campos
administrativos (prueba del certificado con cliente/número), canonicalización
de auditoría (verify + concurrencia).

Pendiente explícito: prueba en dispositivos físicos Android/iPhone (el
viewport móvil emulado no la sustituye).
