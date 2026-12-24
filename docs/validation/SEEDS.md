# Semillas de servicios históricos

Las **semillas** son los datos de entrada de servicios de calibración reales,
extraídos de los libros de Excel que el sistema anterior llenaba para cada
servicio. Sirven para re-ejecutar esos servicios contra cualquier versión del
método y comparar: entre versiones (antes de adoptar un cambio de regla),
contra una línea base guardada (regresión), o contra el propio libro.

**Confidencialidad.** Las semillas contienen datos reales de clientes. Viven
en `references/seeds/` (ignorado por git) y **nunca se versionan ni se
extraen de ahí**. Este documento solo describe el procedimiento.

## Flujo

1. Colocar los libros llenados (`.xlsx`) en `references/seeds/excels/`.
2. `make seeds-extract` — produce `references/seeds/<libro>.seed.json` con
   las entradas del método (una celda vacía es un dato ausente, jamás un
   cero; un tipo inesperado detiene la extracción para registrarlo).
3. `make seeds-check` — ejecuta cada semilla contra la versión piloto y
   compara con su línea base (`references/seeds/baselines/`); la primera vez
   crea la línea base. `SEED_VERSION=otra-v2 make seeds-check` apunta a otra
   versión.
4. Para medir un cambio de regla entre dos versiones:
   `python3 scripts/seed-regression.py --version fase2c-v1 --version nueva-v2`.

## Detalles que importan

- El mapa variable→celda sale de una exportación de la plataforma (por
  omisión, el caso-01 del golden master). Si el método cambia de forma,
  regenerar el mapa con una exportación de la versión vigente
  (`--map` del extractor).
- La igualdad entre ejecuciones es **exacta** (motor determinista). En los
  arrays, la cola de ausentes o texto vacío se recorta antes de comparar:
  una semilla entrega el rango completo de celdas y una captura solo las
  filas usadas, pero describen el mismo dato.
- Los valores **calculados que el libro tenga en caché no son referencia**:
  los libros del ERP se escribían sin recalcular. Para comparar contra Excel
  de verdad está el golden master (`docs/validation/EXCEL_EQUIVALENCE_REPORT.md`).

## Validación de la herramienta

Ida y vuelta verificada: plantilla original + entradas del caso-01 →
extracción → 29/29 entradas idénticas; la semilla ejecutada en la plataforma
reproduce las 376 variables calculadas del caso-01 sin diferencias.

## Semillas desde la base de datos del sistema anterior

Sin los libros llenados, `scripts/seed-from-refdb.py` genera semillas desde
la base real (contenedor `metrocal-refdb`), con el mismo mapeo que usaba el
ERP al escribir el Excel. Estado actual: 50 servicios certificados → 49
ejecutan sin diferencias contra su línea base; 1 falla de forma deliberada
(D-0009: servicio sin prueba de excentricidad, ver
`docs/metrology/DISCREPANCIAS.md`). Las áreas de 5 filas del libro se
rellenan con AUSENTES cuando el servicio capturó menos lecturas: así lo ve
también el Excel (celdas vacías), y un vacío jamás se convierte en cero.

## Validación contra Microsoft Excel de las semillas con pruebas incompletas

El golden master de fase 3 nunca cubrió servicios con menos de 5 lecturas.
El 2026-12-24 se recalcularon en Microsoft Excel real (misma maquinaria de
fase 3) tres semillas reales; artefactos en
`tools/.../outputs/NI-MCIT-B-01/excel-reference-seeds/`:

- `refdb-0746` (kg, repetibilidad=3, excentricidad=3): **752 coincidencias,
  0 diferencias calculadas** — la semántica con pruebas incompletas es
  idéntica a Excel.
- `refdb-0800` (kg, 7 puntos, tabla de conversión; control completo):
  **670 coincidencias, 0 diferencias**.
- `refdb-0773` (g, excentricidad vacía): 609 coincidencias y UNA diferencia
  calculada: `Calibración!C52` — Excel degrada la prueba vacía a **0** y el
  motor la conserva como texto vacío (evidencia que afina D-0009; sin efecto
  aguas abajo en este caso).

Matiz del contraste: `kU(E)!W34` difiere en los tres porque la plantilla
trae `'kg'` de fábrica y el escritor del recálculo no escribe entradas
ausentes; es representación de una ENTRADA, no un cálculo.
