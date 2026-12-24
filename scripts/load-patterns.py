#!/usr/bin/env python3
"""Carga el catálogo de patrones desde la base del sistema anterior (refdb).

Importa, para el método B-01, las masas patrón (method='NI-MCIT-B-01') y los
equipos compartidos entre métodos (method='all': termohigrómetros y
barómetros), respetando su estado activo/inactivo y los códigos TAL CUAL
(espacios y comillas incluidos: son los que referencian los servicios
históricos). Idempotente: el código duplicado se actualiza, no se duplica.
"""

from __future__ import annotations

import json
import os
import subprocess
import time
import urllib.error
import urllib.request

BASE = os.environ.get("BASE_URL", "http://localhost:8080/api")
COOKIE: dict[str, str] = {}

QUERY = """
select json_agg(row_to_json(t)) from (
  select method, equipment, code, brand, traceability, certificate,
         type as usage_type, next_calibration::text, status
  from patterns
  where method in ('NI-MCIT-B-01', 'all')
  order by id
) t
"""


def call(path: str, payload: dict | None = None, method: str | None = None,
         expected: tuple[int, ...] = (200, 201)) -> dict | None:
    request = urllib.request.Request(
        BASE + path,
        data=None if payload is None else json.dumps(payload).encode(),
        method=method or ("POST" if payload is not None else "GET"),
        headers={"Content-Type": "application/json", **COOKIE},
    )
    time.sleep(0.05)
    try:
        with urllib.request.urlopen(request) as response:
            for key, value in response.headers.items():
                if key.lower() == "set-cookie" and "metrocal_session=" in value:
                    COOKIE["Cookie"] = value.split(";")[0]
            return json.loads(response.read() or b"null")
    except urllib.error.HTTPError as error:
        if error.code in expected or error.code == 409:
            return None
        raise


def main() -> int:
    email = os.environ.get("METROCAL_EMAIL", "metrologo@metrocal.local")
    password = os.environ.get("METROCAL_PASSWORD", "demo-metrocal-2026")
    call("/v1/auth/login", {"email": email, "password": password})

    rows = json.loads(subprocess.run(
        ["docker", "exec", "metrocal-refdb", "psql", "-U", "postgres", "-d", "refdb",
         "-tAc", QUERY], capture_output=True, text=True, check=True).stdout)

    existing = {}
    for method in ("NI-MCIT-B-01",):
        for item in (call(f"/v1/methods/{method}/patterns") or {}).get("items", []):
            existing[(item["method_code"], item["code"])] = item

    created = updated = 0
    for row in rows:
        body = {
            "equipment": row["equipment"] or "",
            "code": row["code"],
            "brand": row["brand"] or "",
            "traceability": row["traceability"] or "",
            "certificate": row["certificate"] or "",
            "usage_type": row["usage_type"] or "campo",
            "next_calibration": row["next_calibration"] or "",
        }
        key = (row["method"], row["code"])
        current = existing.get(key)
        if current is None:
            current = call(f"/v1/methods/{row['method']}/patterns", body)
            if current is None:
                continue
            created += 1
        else:
            call(f"/v1/patterns/{current['id']}", body, method="PUT")
            updated += 1
        if bool(current["active"]) != bool(row["status"]):
            call(f"/v1/patterns/{current['id']}/status", {"active": bool(row["status"])},
                 method="PATCH")
    print(f"catálogo: {created} creados, {updated} actualizados, total origen {len(rows)}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
