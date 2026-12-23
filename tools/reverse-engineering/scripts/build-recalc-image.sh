#!/usr/bin/env bash
#
# Construye la imagen de recálculo: LibreOffice Calc headless.
#
# Por omisión LibreOffice conserva los valores en caché que dejó Excel y no
# recalcula nada al abrir un XLSX. El perfil que se copia aquí fuerza
# `OOXMLRecalcMode = 0` (recalcular siempre), que es lo que hace útil la
# imagen.

set -euo pipefail
RAIZ="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
CTX="$(mktemp -d)"
trap 'rm -rf "$CTX"' EXIT

mkdir -p "$CTX/profile/user"
cat > "$CTX/profile/user/registrymodifications.xcu" <<'XCU'
<?xml version="1.0" encoding="UTF-8"?>
<oor:items xmlns:oor="http://openoffice.org/2001/registry" xmlns:xs="http://www.w3.org/2001/XMLSchema">
 <item oor:path="/org.openoffice.Office.Calc/Formula/Load"><prop oor:name="OOXMLRecalcMode" oor:op="fuse"><value>0</value></prop></item>
 <item oor:path="/org.openoffice.Office.Calc/Formula/Load"><prop oor:name="ODFRecalcMode" oor:op="fuse"><value>0</value></prop></item>
</oor:items>
XCU

cat > "$CTX/Dockerfile" <<'DOCKER'
FROM debian:bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends \
      libreoffice-calc ca-certificates \
 && rm -rf /var/lib/apt/lists/*
COPY profile /opt/lo-profile
ENV HOME=/tmp
ENTRYPOINT ["soffice", "--headless", "--norestore", "--nolockcheck", \
            "-env:UserInstallation=file:///opt/lo-profile"]
DOCKER

docker build -t metrocal-recalc:1 "$CTX"
echo "imagen metrocal-recalc:1 lista"
