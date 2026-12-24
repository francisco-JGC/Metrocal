#!/usr/bin/env python3
"""Carga `tbl_densidadpatron` (densidad por material, BD Patron AG14:AI22)
en la versión piloto, extraída del libro original con openpyxl (docker).

La necesita el alta de patrón calculable: la densidad y su incertidumbre se
derivan del material, como hace el propio libro. Idempotente (PUT).
"""

from __future__ import annotations

import json
import os
import subprocess
import time
import urllib.error
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
BASE = os.environ.get("BASE_URL", "http://localhost:8080/api")
COOKIE: dict[str, str] = {}

EXTRACT = r"""
import json
from openpyxl import load_workbook
wb = load_workbook("sources/NI-MCIT-B-01/ni_mcit_b_01.xlsx", data_only=True)
bd = wb["BD Patron"]
rows = []
for row in range(15, 23):
    values = [bd.cell(row=row, column=c).value for c in (33, 34, 35)]
    if values[0]:
        rows.append([str(values[0]).strip(), float(values[1]), float(values[2])])
print(json.dumps(rows, ensure_ascii=False))
"""


def call(path: str, payload=None, method: str | None = None):
    request = urllib.request.Request(
        BASE + path,
        data=None if payload is None else json.dumps(payload).encode(),
        method=method or ("POST" if payload is not None else "GET"),
        headers={"Content-Type": "application/json", **COOKIE},
    )
    time.sleep(0.1)
    with urllib.request.urlopen(request) as response:
        for key, value in response.headers.items():
            if key.lower() == "set-cookie" and "metrocal_session=" in value:
                COOKIE["Cookie"] = value.split(";")[0]
        return json.loads(response.read() or b"null")


def main() -> int:
    extraction = subprocess.run(
        ["docker", "run", "--rm", "-v", f"{ROOT / 'tools/reverse-engineering'}:/w", "-w", "/w",
         "ghcr.io/astral-sh/uv:python3.12-bookworm-slim", "sh", "-c",
         f"uv run python -c '{EXTRACT}'"],
        capture_output=True, text=True, check=True)
    rows = json.loads(extraction.stdout.strip().splitlines()[-1])
    if len(rows) < 8:
        raise SystemExit(f"extracción incompleta: {len(rows)} materiales")

    email = os.environ.get("METROCAL_EMAIL", "metrologo@metrocal.local")
    password = os.environ.get("METROCAL_PASSWORD", "demo-metrocal-2026")
    call("/v1/auth/login", {"email": email, "password": password})
    versions = call("/v1/methods/NI-MCIT-B-01/versions")["items"]
    version_id = next(v["id"] for v in versions if v["label"] == "fase2c-v1")
    call(f"/v1/versions/{version_id}/reference-tables", {
        "name": "tbl_densidadpatron",
        "table_version": "bd-patron-ag14-ai22",
        "columns": [{"name": "c1"}, {"name": "c2"}, {"name": "c3"}],
        "rows": rows,
        "provenance": "BD Patron!AG14:AI22 del libro original (tblDensidadPatron): "
                      "material, densidad supuesta (kg/m3), incertidumbre estándar (kg/m3)",
    }, method="PUT")
    print(f"tbl_densidadpatron cargada: {len(rows)} materiales")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
