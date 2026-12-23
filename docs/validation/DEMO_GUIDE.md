# Guía de la demostración empresarial

**Fecha:** 23 de diciembre de 2026 · Duración sugerida: 25-30 min.

## Preparación (una sola vez)

```bash
make up && make migrate
DEMO_PASSWORD='<elegir una>' python3 scripts/demo-seed.py
```

El sembrador es **idempotente** (se puede repetir) y crea: cuentas por rol
(`admin|metrologo|tecnico|auditor @metrocal.local`), el método NI-MCIT-B-01
(fase2c-v1) con sus 5 perfiles de certificado, el método sintético
DEMO-TERMO-01, y una calibración de ejemplo con 3 ejecuciones históricas y un
PDF. Todos los datos son sintéticos. **La contraseña se pasa por entorno:
jamás credenciales fijas en configuración de producción.**

Verificación previa: `cd apps/web && npx playwright test e2e/demo-journey.spec.ts`
reproduce el recorrido completo automáticamente (43 s).

## El recorrido (16 pasos)

| # | Paso | Dónde |
|---|---|---|
| 1 | Iniciar sesión como metrólogo | `/` |
| 2 | Abrir NI-MCIT-B-01 | Métodos → NI-MCIT-B-01 → fase2c-v1 |
| 3 | Bloques de procesamiento | botón **Diseñador visual** (lista de 14 bloques) |
| 4 | Grafo de dependencias | mismo diseñador (aristas = dependencias reales del motor; probar el foco con `u_rep`) |
| 5 | Calibración desde un teléfono | **Capturar calibración** (el mismo recorrido pasa las E2E en viewport Pixel 7) — rellenar "Identificación" |
| 6 | Capturar mediciones | tablas por bloque, teclado numérico, autoguardado (recargar para demostrarlo) |
| 7 | Ejecutar | **Procesar calibración** (motor Rust, ~70 ms) |
| 8 | Resultados | tabla "Resultados por punto" |
| 9 | Auditar una operación | la traza bajo los resultados: fórmula + valores + dependencias de cualquier variable |
| 10 | Clonar versión | volver a la versión → **Clonar versión** |
| 11 | Modificar fórmula | seleccionar p. ej. `c_cmc_m17`, editar, **Probar con datos de ejemplo** |
| 12 | Recalcular | **Laboratorio de pruebas** → ejecutar |
| 13 | Comparar ejecuciones | histórico del laboratorio → comparar |
| 14 | Generar certificado | **Certificados** → elegir ejecución + perfil `+ONA_kg` → **Generar PDF** |
| 15 | Descargar PDF | botón **Descargar PDF** (hash SHA-256 visible; marca BORRADOR) |
| 16 | Historial de auditoría | menú **Auditoría**: cada paso anterior con el usuario responsable |

## Qué subrayar

- Nada requiere terminal, scripts ni tocar la base.
- Todo resultado lleva `BORRADOR — RESULTADOS NO VALIDADOS`.
- 13/14 casos coinciden con Microsoft Excel recalculado (y el discrepante es
  un defecto del libro, no de la plataforma): `EXCEL_EQUIVALENCE_REPORT.md`.
- El método sintético DEMO-TERMO-01 demuestra que nada está cableado a
  NI-MCIT-B-01.
