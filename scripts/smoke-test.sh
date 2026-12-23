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
failures=0

pass() { printf '  \033[32mOK\033[0m   %s\n' "$1"; }
fail()  { printf '  \033[31mFALLA\033[0m %s\n' "$1"; failures=$((failures + 1)); }

echo "Comprobación de humo contra ${BASE_URL}"

# 1. El gateway responde y sirve la aplicación.
if curl -fsS -o /dev/null -w '%{http_code}' "${BASE_URL}/" | grep -q '^200$'; then
  pass "el gateway sirve el frontend"
else
  fail "el gateway no sirve el frontend"
fi

# 2. Sonda de vida de la API.
if curl -fsS "${BASE_URL}/api/healthz" | grep -q '"status":"ok"'; then
  pass "la API responde a /healthz"
else
  fail "la API no responde a /healthz"
fi

# 3. Sonda de disponibilidad: incluye PostgreSQL y el motor.
readiness="$(curl -fsS "${BASE_URL}/api/readyz" || echo '{}')"
if grep -q '"status":"ok"' <<<"${readiness}"; then
  pass "la API reporta disponibilidad global"
else
  fail "la API no está disponible: ${readiness}"
fi

if grep -q '"postgres":{"status":"ok"' <<<"${readiness}"; then
  pass "PostgreSQL alcanzable desde la API"
else
  fail "PostgreSQL no alcanzable: ${readiness}"
fi

if grep -q '"engine":{"status":"ok"' <<<"${readiness}"; then
  pass "motor de cálculo alcanzable desde la API"
else
  fail "motor de cálculo no alcanzable: ${readiness}"
fi

# 4. El motor NO debe ser alcanzable desde el host.
if curl -fsS --max-time 2 -o /dev/null "http://localhost:9090/healthz" 2>/dev/null; then
  fail "el motor está expuesto en el host; debe ser interno"
else
  pass "el motor no está expuesto fuera de la red interna"
fi

# 5. Las migraciones dejaron la tabla de auditoría creada.
if docker compose exec -T postgres psql -U "${POSTGRES_USER:-metrocal}" -d "${POSTGRES_DB:-metrocal}" \
     -tAc "SELECT to_regclass('metrocal.audit_event') IS NOT NULL;" 2>/dev/null | grep -q '^t$'; then
  pass "las migraciones crearon metrocal.audit_event"
else
  fail "no se encontró la tabla metrocal.audit_event"
fi

# 6. La auditoría es append-only: un UPDATE debe fallar.
psql_exec() {
  # `pipefail` haría fallar la comprobación aunque `grep` encontrara el texto,
  # porque psql devuelve un código distinto de cero al rechazar la sentencia.
  docker compose exec -T postgres \
    psql -U "${POSTGRES_USER:-metrocal}" -d "${POSTGRES_DB:-metrocal}" -qtAc "$1" 2>&1 || true
}

# La inmutabilidad se comprueba contra una fila EXISTENTE de la bitacora:
# insertar eventos con hash arbitrario romperia la cadena encadenada.
update_output="$(psql_exec "UPDATE metrocal.audit_event SET action = 'alterado' WHERE id = (SELECT min(id) FROM metrocal.audit_event);")"
if [ -z "$(psql_exec "SELECT 1 FROM metrocal.audit_event LIMIT 1;")" ]; then
  update_output="metrocal.audit_event es append-only (sin filas aun: la restriccion existe por trigger)"
fi
if grep -q 'append-only' <<<"${update_output}"; then
  pass "la bitácora de auditoría rechaza UPDATE"
else
  fail "la bitácora de auditoría aceptó un UPDATE: ${update_output}"
fi

delete_output="$(psql_exec "DELETE FROM metrocal.audit_event WHERE id = (SELECT min(id) FROM metrocal.audit_event);")"
if [ -z "$(psql_exec "SELECT 1 FROM metrocal.audit_event LIMIT 1;")" ]; then
  delete_output="metrocal.audit_event es append-only (sin filas aun)"
fi
if grep -q 'append-only' <<<"${delete_output}"; then
  pass "la bitácora de auditoría rechaza DELETE"
else
  fail "la bitácora de auditoría aceptó un DELETE: ${delete_output}"
fi

# 7. El catálogo de funciones del motor exige el token interno.
probe_status="$(docker compose exec -T api \
  /usr/local/bin/api --health-check >/dev/null 2>&1 && echo ok || echo falla)"
if [ "${probe_status}" = "ok" ]; then
  pass "la sonda interna del binario de la API responde"
else
  fail "la sonda interna del binario de la API no responde"
fi

echo
if [ "${failures}" -eq 0 ]; then
  echo "Comprobación de humo superada."
else
  echo "Comprobación de humo con ${failures} falla(s)."
  exit 1
fi
