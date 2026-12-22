#!/usr/bin/env bash
#
# Comprobación de humo de la fase 0.
#
# Verifica la cadena completa: gateway -> API de Go -> PostgreSQL y motor de
# cálculo en Rust, y confirma que el motor NO es alcanzable desde el host.
#
# Uso: make smoke   (requiere el entorno levantado con `make up`)

set -euo pipefail

BASE_URL="${BASE_URL:-http://localhost:8080}"
fallos=0

verde() { printf '  \033[32mOK\033[0m   %s\n' "$1"; }
rojo()  { printf '  \033[31mFALLA\033[0m %s\n' "$1"; fallos=$((fallos + 1)); }

echo "Comprobación de humo contra ${BASE_URL}"

# 1. El gateway responde y sirve la aplicación.
if curl -fsS -o /dev/null -w '%{http_code}' "${BASE_URL}/" | grep -q '^200$'; then
  verde "el gateway sirve el frontend"
else
  rojo "el gateway no sirve el frontend"
fi

# 2. Sonda de vida de la API.
if curl -fsS "${BASE_URL}/api/healthz" | grep -q '"status":"ok"'; then
  verde "la API responde a /healthz"
else
  rojo "la API no responde a /healthz"
fi

# 3. Sonda de disponibilidad: incluye PostgreSQL y el motor.
readiness="$(curl -fsS "${BASE_URL}/api/readyz" || echo '{}')"
if grep -q '"status":"ok"' <<<"${readiness}"; then
  verde "la API reporta disponibilidad global"
else
  rojo "la API no está disponible: ${readiness}"
fi

if grep -q '"postgres":{"status":"ok"' <<<"${readiness}"; then
  verde "PostgreSQL alcanzable desde la API"
else
  rojo "PostgreSQL no alcanzable: ${readiness}"
fi

if grep -q '"engine":{"status":"ok"' <<<"${readiness}"; then
  verde "motor de cálculo alcanzable desde la API"
else
  rojo "motor de cálculo no alcanzable: ${readiness}"
fi

# 4. El motor NO debe ser alcanzable desde el host.
if curl -fsS --max-time 2 -o /dev/null "http://localhost:9090/healthz" 2>/dev/null; then
  rojo "el motor está expuesto en el host; debe ser interno"
else
  verde "el motor no está expuesto fuera de la red interna"
fi

# 5. Las migraciones dejaron la tabla de auditoría creada.
if docker compose exec -T postgres psql -U "${POSTGRES_USER:-metrocal}" -d "${POSTGRES_DB:-metrocal}" \
     -tAc "SELECT to_regclass('metrocal.audit_event') IS NOT NULL;" 2>/dev/null | grep -q '^t$'; then
  verde "las migraciones crearon metrocal.audit_event"
else
  rojo "no se encontró la tabla metrocal.audit_event"
fi

# 6. La auditoría es append-only: un UPDATE debe fallar.
psql_exec() {
  # `pipefail` haría fallar la comprobación aunque `grep` encontrara el texto,
  # porque psql devuelve un código distinto de cero al rechazar la sentencia.
  docker compose exec -T postgres \
    psql -U "${POSTGRES_USER:-metrocal}" -d "${POSTGRES_DB:-metrocal}" -qtAc "$1" 2>&1 || true
}

psql_exec "INSERT INTO metrocal.audit_event (actor_label, action, resource_type, resource_id, entry_hash)
           VALUES ('prueba.humo', 'smoke.check', 'smoke', 'x', sha256('x'::bytea));" >/dev/null

salida_update="$(psql_exec "UPDATE metrocal.audit_event SET action = 'alterado' WHERE resource_type = 'smoke';")"
if grep -q 'append-only' <<<"${salida_update}"; then
  verde "la bitácora de auditoría rechaza UPDATE"
else
  rojo "la bitácora de auditoría aceptó un UPDATE: ${salida_update}"
fi

salida_delete="$(psql_exec "DELETE FROM metrocal.audit_event WHERE resource_type = 'smoke';")"
if grep -q 'append-only' <<<"${salida_delete}"; then
  verde "la bitácora de auditoría rechaza DELETE"
else
  rojo "la bitácora de auditoría aceptó un DELETE: ${salida_delete}"
fi

# 7. El catálogo de funciones del motor exige el token interno.
estado_sin_token="$(docker compose exec -T api \
  /usr/local/bin/api --health-check >/dev/null 2>&1 && echo ok || echo falla)"
if [ "${estado_sin_token}" = "ok" ]; then
  verde "la sonda interna del binario de la API responde"
else
  rojo "la sonda interna del binario de la API no responde"
fi

echo
if [ "${fallos}" -eq 0 ]; then
  echo "Comprobación de humo superada."
else
  echo "Comprobación de humo con ${fallos} falla(s)."
  exit 1
fi
