#!/usr/bin/env python3
"""Carga la cadena metrologica de NI-MCIT-B-01 en la plataforma y la ejecuta.

Lee el artefacto `method-chain.json` producido por `metrocal-re import-chain`,
crea una version nueva del metodo, sube bloques, variables y tablas de
referencia por la API publica, valida la definicion en el motor y lanza una
ejecucion de laboratorio con datos sinteticos de demostracion.

Los datos sinteticos NO son una calibracion real: solo prueban que la cadena
calcula de extremo a extremo.
"""

from __future__ import annotations

import json
import os
import sys
import time
import urllib.request
from pathlib import Path
from typing import Any

BASE_URL = os.environ.get("BASE_URL", "http://localhost:8080/api")
CHAIN_PATH = Path(
    os.environ.get(
        "CHAIN_PATH",
        "tools/reverse-engineering/outputs/NI-MCIT-B-01/method-chain.json",
    )
)
METHOD_CODE = "NI-MCIT-B-01"


def call(method: str, path: str, payload: Any | None = None) -> Any:
    """Llama a la API y devuelve el JSON; en error imprime el cuerpo y sale."""
    body = None if payload is None else json.dumps(payload).encode()
    request = urllib.request.Request(
        f"{BASE_URL}{path}",
        data=body,
        method=method,
        headers={"Content-Type": "application/json"},
    )
    # Espaciado minimo para no disparar el limite de tasa de la pasarela.
    time.sleep(0.15)
    for attempt in range(8):
        try:
            with urllib.request.urlopen(request) as response:
                return json.loads(response.read() or b"null")
        except urllib.error.HTTPError as error:
            if error.code in (429, 503):
                # Limite de tasa de la pasarela: espera creciente y reintento.
                time.sleep(1.5 * (attempt + 1))
                continue
            detail = error.read().decode(errors="replace")
            print(f"ERROR {method} {path}: {error.code}\n{detail}", file=sys.stderr)
            raise SystemExit(1)
    print(f"ERROR {method} {path}: limite de tasa persistente", file=sys.stderr)
    raise SystemExit(1)


def number(value: float) -> dict[str, Any]:
    return {"kind": "number", "value": value}


def text(value: str) -> dict[str, Any]:
    return {"kind": "text", "value": value}


def series(values: list[float]) -> dict[str, Any]:
    """Serie de numeros como la espera el motor (columna de bloque)."""
    return {"kind": "array", "value": [number(v) for v in values]}


def main() -> int:
    chain = json.loads(CHAIN_PATH.read_text())

    methods = call("GET", "/v1/methods")["items"]
    method = next(m for m in methods if m["code"] == METHOD_CODE)

    label = os.environ.get("VERSION_LABEL", "fase2b-cadena-v2")
    existing = call("GET", f"/v1/methods/{METHOD_CODE}/versions")
    version = next(
        (v for v in existing.get("items", []) if v["label"] == label), None
    )
    if version is None:
        version = call(
            "POST",
            "/v1/versions",
            {
                "method_id": method["id"],
                "label": label,
                "numeric_policy": {"id": "binary64-sin-redondeo-intermedio-v1"},
                "notes": chain["statement"],
            },
        )
        print(f"version creada: {version['id']} ({label})")
    else:
        print(f"version reutilizada: {version['id']} ({label})")
    version_id = version["id"]

    for block in chain["blocks"]:
        call("PUT", f"/v1/versions/{version_id}/blocks", block)
    print(f"bloques cargados: {len(chain['blocks'])}")

    for variable in chain["variables"]:
        call("PUT", f"/v1/versions/{version_id}/variables", variable)
    print(f"variables cargadas: {len(chain['variables'])}")

    for table in chain["reference_tables"]:
        call("PUT", f"/v1/versions/{version_id}/reference-tables", table)
    print(f"tablas cargadas: {len(chain['reference_tables'])}")

    validation = call("POST", f"/v1/versions/{version_id}/validate", {})
    print(f"validacion del motor: {json.dumps(validation, ensure_ascii=False)[:400]}")

    # Datos sinteticos: balanza de 600 g, d = 0.01 g, punto de 200 g.
    inputs: dict[str, Any] = {
        "UnidadPatron": text("g"),
        "UnidadEscala": text("g"),
        "c_ku_e_e4": number(0.01),
        "c_ku_e_e5": number(0.01),
        "c_ku_e_e6": number(0),
        "sigma_c1": number(0.0003),
        "sigma_D1": number(0.0002),
        "sigma_b1": number(0.0001),
        "sigma_conv1": number(0),
        "c_calibracion_c50": number(200),
        "c_cmc_j16": number(200),
        "linealidad__masa_conv": series([0, 100, 200, 300, 400, 500]),
        "linealidad__indicacion": series([0, 100.0, 200.01, 300.01, 400.02, 500.02]),
        "linealidad__sin_carga": series([0, 0, 0, 0, 0, 0]),
        "repetibilidad__indicacion": series([200.0, 200.01, 200.0, 199.99, 200.01]),
        "repetibilidad__sin_carga": series([0, 0, 0, 0, 0]),
        "excentricidad__indicacion": series([200.0, 200.02, 199.98, 200.01, 199.99]),
        "excentricidad__sin_carga": series([0, 0, 0, 0, 0]),
    }
    run = call(
        "POST",
        "/v1/runs/laboratory",
        {"version_id": version_id, "inputs": inputs},
    )
    print("\n=== ejecucion de laboratorio ===")
    print(json.dumps(run, indent=2, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
