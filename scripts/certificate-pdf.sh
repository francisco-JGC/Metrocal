#!/usr/bin/env bash
#
# Genera el PDF preliminar de una ejecución y lo registra con su hash.
#
# El HTML lo produce la API de Go a partir de la ejecución persistida; la
# conversión a PDF la hace Chromium en modo headless dentro de un contenedor,
# de modo que no hace falta instalar nada en el equipo.
#
#   El documento lleva siempre la advertencia de BORRADOR: ningún método está
#   aprobado y la plataforma no emite certificados oficiales.
#
# Uso: scripts/certificate-pdf.sh <id-de-ejecución> [perfil]

set -euo pipefail

RUN="${1:?uso: certificate-pdf.sh <id-de-ejecución> [perfil]}"
PROFILE="${2:-+ONA_kg}"
API="${API_BASE_URL:-http://localhost:8080/api}"
OUTPUT_DIR="${OUTPUT_DIR:-outputs/certificates}"
IMAGE="metrocal-chromium:1"

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"
mkdir -p "$OUTPUT_DIR"

if ! docker image inspect "$IMAGE" >/dev/null 2>&1; then
  echo "── construyendo la imagen de Chromium (solo la primera vez)"
  BUILD_CONTEXT="$(mktemp -d)"; trap 'rm -rf "$BUILD_CONTEXT"' EXIT
  cat > "$BUILD_CONTEXT/Dockerfile" <<'DOCKER'
FROM debian:bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends \
      chromium fonts-dejavu-core ca-certificates \
 && rm -rf /var/lib/apt/lists/*
ENV HOME=/tmp
DOCKER
  docker build -q -t "$IMAGE" "$BUILD_CONTEXT" >/dev/null
fi

echo "── 1/3  obteniendo el documento de la ejecución $RUN"
curl -fsS ${COOKIE_JAR:+-b "$COOKIE_JAR"} "$API/v1/runs/$RUN/certificate" -o "$OUTPUT_DIR/$RUN.html"

echo "── 2/3  convirtiendo a PDF con Chromium headless"
docker run --rm -v "$ROOT/$OUTPUT_DIR":/data "$IMAGE" \
  chromium --headless --no-sandbox --disable-gpu --disable-dev-shm-usage \
    --no-pdf-header-footer --print-to-pdf=/data/"$RUN".pdf \
    /data/"$RUN".html >/dev/null 2>&1

PDF="$OUTPUT_DIR/$RUN.pdf"
[ -s "$PDF" ] || { echo "   Chromium no generó el PDF" >&2; exit 1; }
HASH="$(shasum -a 256 "$PDF" | cut -d' ' -f1)"
BYTES="$(wc -c <"$PDF" | tr -d ' ')"

echo "── 3/3  registrando el borrador con su hash"
curl -fsS ${COOKIE_JAR:+-b "$COOKIE_JAR"} -X POST "$API/v1/runs/$RUN/certificate-drafts" \
  -H 'content-type: application/json' \
  -d "{\"profile\":\"$PROFILE\",\"pdf_sha256\":\"$HASH\",\"pdf_bytes\":$BYTES,\"storage_key\":\"$PDF\"}" \
  | python3 -m json.tool

echo
echo "PDF:    $PDF  ($BYTES bytes)"
echo "sha256: $HASH"
