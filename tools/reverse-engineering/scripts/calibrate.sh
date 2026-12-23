#!/usr/bin/env bash
#
# Tubería de calibración NI-MCIT-B-01: rellenar → recalcular → leer resultados.
#
# Reproduce lo que el servicio de producción hace en Windows con Excel COM,
# pero sin Windows y sin Excel: el recálculo lo hace LibreOffice Calc en modo
# headless dentro de un contenedor.
#
#   ADVERTENCIA METROLÓGICA
#   LibreOffice NO es Excel. Los resultados de esta tubería sirven para la
#   ingeniería inversa, NO como prueba de equivalencia. La validación
#   definitiva exige recalcular en un entorno de Excel autorizado.
#
# Uso:
#   scripts/calibrate.sh cases/mi-caso.json [directorio-de-salida]

set -euo pipefail

CASE_FILE="${1:?uso: calibrate.sh <caso.json> [salida]}"
OUTPUT_DIR="${2:-outputs/calibrations/$(basename "${CASE_FILE%.json}")}"

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
# Rutas relativas a la raíz del proyecto: dentro del contenedor el
# repositorio se monta en otro punto, y una ruta absoluta del anfitrión
# no existiría allí.
TEMPLATE="sources/NI-MCIT-B-01/ni_mcit_b_01.xlsx"
EXPECTED_SHA="e01ea0334e9f3daf76868e552e44acf5589aa0217c998af0b9f0032fd0f76a18"

PYTHON_IMAGE="ghcr.io/astral-sh/uv:python3.12-bookworm-slim"
LIBREOFFICE_IMAGE="metrocal-recalc:1"

cd "$ROOT"
mkdir -p "$OUTPUT_DIR"

uv_run() { docker run --rm -v "$ROOT":/w -w /w "$PYTHON_IMAGE" uv run "$@"; }

echo "── 1/3  escribiendo el caso en una copia del libro"
uv_run metrocal-re fill "$CASE_FILE" \
  --template "$TEMPLATE" \
  --output   "$OUTPUT_DIR/libro.xlsx" \
  --expect-sha256 "$EXPECTED_SHA"

echo "── 2/3  recalculando con LibreOffice Calc (headless)"
if ! docker image inspect "$LIBREOFFICE_IMAGE" >/dev/null 2>&1; then
  echo "   falta la imagen $LIBREOFFICE_IMAGE; constrúyala con scripts/build-recalc-image.sh" >&2
  exit 1
fi
docker run --rm -v "$ROOT/$OUTPUT_DIR":/data "$LIBREOFFICE_IMAGE" \
  --convert-to xlsx:"Calc MS Excel 2007 XML" --outdir /data/recalculado /data/libro.xlsx \
  >/dev/null
mv "$OUTPUT_DIR/recalculado/libro.xlsx" "$OUTPUT_DIR/libro-recalculado.xlsx"
rmdir "$OUTPUT_DIR/recalculado"

echo "── 3/3  leyendo los resultados del certificado"
uv_run metrocal-re results "$OUTPUT_DIR/libro-recalculado.xlsx" \
  --case "$CASE_FILE" --output "$OUTPUT_DIR/resultados.json"

echo
echo "Listo. Artefactos en $OUTPUT_DIR/"
ls -1 "$OUTPUT_DIR" | sed 's|^|  |'
