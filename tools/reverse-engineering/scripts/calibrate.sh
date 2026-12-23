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

CASO="${1:?uso: calibrate.sh <caso.json> [salida]}"
SALIDA="${2:-outputs/calibrations/$(basename "${CASO%.json}")}"

RAIZ="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
# Rutas relativas a la raíz del proyecto: dentro del contenedor el
# repositorio se monta en otro punto, y una ruta absoluta del anfitrión
# no existiría allí.
PLANTILLA="sources/NI-MCIT-B-01/ni_mcit_b_01.xlsx"
SHA_ESPERADO="e01ea0334e9f3daf76868e552e44acf5589aa0217c998af0b9f0032fd0f76a18"

IMAGEN_PY="ghcr.io/astral-sh/uv:python3.12-bookworm-slim"
IMAGEN_LO="metrocal-recalc:1"

cd "$RAIZ"
mkdir -p "$SALIDA"

uv_run() { docker run --rm -v "$RAIZ":/w -w /w "$IMAGEN_PY" uv run "$@"; }

echo "── 1/3  escribiendo el caso en una copia del libro"
uv_run metrocal-re fill "$CASO" \
  --template "$PLANTILLA" \
  --output   "$SALIDA/libro.xlsx" \
  --expect-sha256 "$SHA_ESPERADO"

echo "── 2/3  recalculando con LibreOffice Calc (headless)"
if ! docker image inspect "$IMAGEN_LO" >/dev/null 2>&1; then
  echo "   falta la imagen $IMAGEN_LO; constrúyala con scripts/build-recalc-image.sh" >&2
  exit 1
fi
docker run --rm -v "$RAIZ/$SALIDA":/data "$IMAGEN_LO" \
  --convert-to xlsx:"Calc MS Excel 2007 XML" --outdir /data/recalculado /data/libro.xlsx \
  >/dev/null
mv "$SALIDA/recalculado/libro.xlsx" "$SALIDA/libro-recalculado.xlsx"
rmdir "$SALIDA/recalculado"

echo "── 3/3  leyendo los resultados del certificado"
uv_run metrocal-re results "$SALIDA/libro-recalculado.xlsx" \
  --case "$CASO" --output "$SALIDA/resultados.json"

echo
echo "Listo. Artefactos en $SALIDA/"
ls -1 "$SALIDA" | sed 's|^|  |'
