#!/usr/bin/env bash
#
# Limpieza del entorno de DESARROLLO: elimina los métodos y versiones de
# prueba que acumulan las corridas E2E (DEMO-E2E-*, clones e2e-*/demo-j-*),
# conservando únicamente el método oficial y su versión validada.
#
# Qué conserva:
#   - NI-MCIT-B-01 · fase2c-v1, con TODAS sus ejecuciones, sesiones,
#     certificados y los 5 perfiles ONA.
#   - La bitácora de auditoría completa (append-only: jamás se toca).
#
# Qué elimina:
#   - Todos los demás métodos y sus versiones (sintéticos de prueba).
#   - Las demás versiones del método oficial (clones de pruebas e históricas
#     ya superadas).
#   - Las plantillas de subproceso cuyo origen es una versión eliminada.
#
# SOLO entorno de desarrollo. El producto deliberadamente NO borra métodos
# (inmutabilidad); este script existe porque las pruebas E2E crean datos de
# usar y tirar en la misma base. No usar jamás contra datos reales.

set -euo pipefail

KEEP_METHOD="${KEEP_METHOD:-NI-MCIT-B-01}"
KEEP_LABEL="${KEEP_LABEL:-fase2c-v1}"

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

docker compose --project-directory "$ROOT" exec -T postgres \
  psql -U "${POSTGRES_USER:-metrocal}" -d "${POSTGRES_DB:-metrocal}" \
  -v ON_ERROR_STOP=1 \
  -v keep_method="$KEEP_METHOD" -v keep_label="$KEEP_LABEL" <<'SQL'
BEGIN;

-- Versiones que sobreviven: la validada del método oficial.
CREATE TEMPORARY TABLE junk_version ON COMMIT DROP AS
SELECT v.id
FROM metrocal.method_version v
JOIN metrocal.calibration_method m ON m.id = v.method_id
WHERE NOT (m.code = :'keep_method' AND v.label = :'keep_label');

-- Plantillas extraídas de versiones que se van (la FK no es CASCADE).
DELETE FROM metrocal.subprocess_template
WHERE origin_version_id IN (SELECT id FROM junk_version);

-- Ejecuciones y sesiones (las FK hacia la versión son RESTRICT a propósito).
DELETE FROM metrocal.calculation_run
WHERE version_id IN (SELECT id FROM junk_version);
DELETE FROM metrocal.calibration_session
WHERE version_id IN (SELECT id FROM junk_version);

-- Versiones (variables, bloques, tablas, formularios y perfiles caen en
-- cascada) y después los métodos que quedaron sin versiones.
DELETE FROM metrocal.method_version
WHERE id IN (SELECT id FROM junk_version);
DELETE FROM metrocal.calibration_method
WHERE code <> :'keep_method';

SELECT (SELECT count(*) FROM metrocal.calibration_method)   AS metodos,
       (SELECT count(*) FROM metrocal.method_version)       AS versiones,
       (SELECT count(*) FROM metrocal.calculation_run)      AS ejecuciones,
       (SELECT count(*) FROM metrocal.calibration_session)  AS sesiones,
       (SELECT count(*) FROM metrocal.certificate_profile)  AS perfiles,
       (SELECT count(*) FROM metrocal.subprocess_template)  AS plantillas;

COMMIT;
SQL
