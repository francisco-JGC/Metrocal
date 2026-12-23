#!/usr/bin/env python3
"""Carga el metodo integral NI-MCIT-B-01 en la plataforma y lo ejecuta.

Lee el artefacto `method-full.json` del importador, crea (o reutiliza) una
version del metodo, sube bloques, variables y tablas de referencia por la API
publica, valida la definicion en el motor y lanza una ejecucion de
laboratorio con un escenario sintetico de demostracion: balanza de 600 g con
d = 0.01 g y tres puntos de calibracion (100, 200 y 500 g) cuyos patrones se
eligen del propio catalogo importado.

Los datos sinteticos NO son una calibracion real: solo prueban que la cadena
calcula de extremo a extremo sin valores intermedios capturados a mano.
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
        "tools/reverse-engineering/outputs/NI-MCIT-B-01/method-full.json",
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
        headers={"Content-Type": "application/json", **(
            {"Cookie": SESSION["cookie"]} if SESSION else {}
        )},
    )
    # Espaciado minimo para no disparar el limite de tasa de la pasarela.
    time.sleep(0.12)
    for attempt in range(8):
        try:
            with urllib.request.urlopen(request) as response:
                return json.loads(response.read() or b"null")
        except urllib.error.HTTPError as error:
            if error.code in (429, 503):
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


def number_series(values: list[float], pad_to: int = 0) -> dict[str, Any]:
    """Serie numerica; `pad_to` rellena con ausentes hasta la cuadricula fija.

    La hoja original siempre tiene todas sus filas (las vacias producen "");
    el relleno con ausentes reproduce exactamente esa semantica.
    """
    cells: list[dict[str, Any]] = [number(v) for v in values]
    while len(cells) < pad_to:
        cells.append({"kind": "missing"})
    return {"kind": "array", "value": cells}


def text_series(values: list[str]) -> dict[str, Any]:
    return {"kind": "array", "value": [text(v) for v in values]}


def pick_codes(chain: dict[str, Any], nominals: list[float]) -> dict[float, str]:
    """Elige del catalogo importado un codigo de patron por masa nominal."""
    catalog = next(
        t for t in chain["reference_tables"] if t["name"] == "tblbd_patronmasa"
    )
    by_nominal: dict[float, str] = {}
    for row in catalog["rows"]:
        code, nominal = row[1], row[4]
        if isinstance(nominal, (int, float)) and isinstance(code, str):
            for wanted in nominals:
                if wanted not in by_nominal and nominal == wanted:
                    by_nominal[wanted] = code
    missing = [n for n in nominals if n not in by_nominal]
    if missing:
        print(f"ERROR: el catalogo no tiene patrones de {missing} g", file=sys.stderr)
        raise SystemExit(1)
    return by_nominal


#: Cookie de sesion obtenida en el login; se envia en cada llamada.
SESSION: dict[str, str] = {}


def login() -> None:
    """Inicia sesion con las credenciales de entorno (cuenta de demo local)."""
    email = os.environ.get("LOGIN_EMAIL", "admin@metrocal.local")
    password = os.environ.get("LOGIN_PASSWORD", "demo-metrocal-2026")
    request = urllib.request.Request(
        f"{BASE_URL}/v1/auth/login",
        data=json.dumps({"email": email, "password": password}).encode(),
        method="POST",
        headers={"Content-Type": "application/json"},
    )
    # El login tiene limite de tasa deliberado: espera creciente.
    for attempt in range(8):
        try:
            with urllib.request.urlopen(request) as response:
                for header, value in response.headers.items():
                    if header.lower() == "set-cookie" and "metrocal_session=" in value:
                        SESSION["cookie"] = value.split(";", 1)[0]
            break
        except urllib.error.HTTPError as error:
            if error.code in (429, 503):
                time.sleep(4.0 * (attempt + 1))
                continue
            raise
    if "cookie" not in SESSION:
        print("ERROR: el login no devolvio cookie de sesion", file=sys.stderr)
        raise SystemExit(1)


def main() -> int:
    chain = json.loads(CHAIN_PATH.read_text())
    login()

    methods = call("GET", "/v1/methods")["items"]
    method = next(m for m in methods if m["code"] == METHOD_CODE)

    label = os.environ.get("VERSION_LABEL", "fase2c-v1")
    existing = call("GET", f"/v1/methods/{METHOD_CODE}/versions")
    version = next((v for v in existing.get("items", []) if v["label"] == label), None)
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

    for index, variable in enumerate(chain["variables"], start=1):
        call("PUT", f"/v1/versions/{version_id}/variables", variable)
        if index % 100 == 0:
            print(f"  variables: {index}/{len(chain['variables'])}")
    print(f"variables cargadas: {len(chain['variables'])}")

    for table in chain["reference_tables"]:
        call("PUT", f"/v1/versions/{version_id}/reference-tables", table)
    print(f"tablas cargadas: {len(chain['reference_tables'])}")

    validation = call("POST", f"/v1/versions/{version_id}/validate", {})
    if not validation.get("valid"):
        print("VALIDACION RECHAZADA:")
        print(json.dumps(validation, indent=2, ensure_ascii=False)[:2000])
        return 1
    print(f"validacion del motor: valida ({len(validation.get('execution_order', []))} pasos)")

    if os.environ.get("SKIP_RUN") == "1":
        return 0

    # --- escenario sintetico: tres puntos con patrones reales del catalogo ---
    codes = pick_codes(chain, [100.0, 200.0, 500.0])
    inputs: dict[str, Any] = {
        "UnidadPatron": text("g"),
        "UnidadEscala": text("g"),
        "c_calibracion_c16": number(0.01),
        "c_ku_e_e6": number(0),
        "PuntoRep": number(2),
        "PuntoEcc": number(2),
        "c_general_i6": number(20.1),
        "c_general_i7": number(20.3),
        "c_general_i11": number(45.0),
        "c_general_i12": number(46.0),
        "c_general_i16": number(1013.0),
        "c_general_i17": number(1012.0),
        "comp_punto_1__codigo": text_series([codes[100.0]]),
        "comp_punto_2__codigo": text_series([codes[200.0]]),
        "comp_punto_3__codigo": text_series([codes[500.0]]),
        "empuje__codigo": text_series([codes[100.0], codes[200.0], codes[500.0]]),
        "linealidad__indicacion": number_series([0, 100.0, 200.01, 500.02], pad_to=11),
        "linealidad__sin_carga": number_series([0, 0, 0, 0], pad_to=11),
        "repetibilidad__indicacion": number_series([200.0, 200.01, 200.0, 199.99, 200.01]),
        "repetibilidad__sin_carga": number_series([0, 0, 0, 0, 0]),
        "excentricidad__indicacion": number_series([200.0, 200.02, 199.98, 200.01, 199.99]),
        "excentricidad__sin_carga": number_series([0, 0, 0, 0, 0]),
    }
    run = call("POST", "/v1/runs/laboratory", {"version_id": version_id, "inputs": inputs})
    print("\n=== ejecucion de laboratorio ===")
    print("status:", run["status"])
    if run.get("error_detail"):
        print("error:", json.dumps(run["error_detail"], ensure_ascii=False)[:800])
        return 1
    interesting = [
        "punto1", "punto2", "punto3", "sigma_c2", "sigma_D2", "sigma_b2", "sigma_conv2",
        "c_ku_e_x8", "c_ku_e_x12", "u_rep", "u_ecc",
        "c_ku_e_h20", "c_ku_e_i20", "c_ku_e_j20",
        "c_ku_e_g51", "c_ku_e_g52", "c_ku_e_h51_k", "c_ku_e_h52_k",
        "c_ku_e_t22", "c_ku_e_u22", "c_ku_e_v22", "c_ku_e_w22", "c_ku_e_x22", "c_ku_e_y22",
        "c_ku_e_t23", "c_ku_e_v23", "c_ku_e_x23",
        "c_cmc_j17", "c_cmc_l17", "c_cmc_m17",
    ]
    values = run.get("intermediate") or {}
    for key in interesting:
        held = values.get(key)
        if held is not None:
            print(f"  {key:16} {held.get('value')}")
    arrays = ["linealidad__masa_conv", "linealidad__error_ind", "comp_punto_2__mc",
              "comp_punto_2__u_dmc", "comp_punto_2__u_dmb", "empuje__u_dmb_kg"]
    for key in arrays:
        held = values.get(key)
        if held is not None and isinstance(held.get("value"), list):
            print(f"  {key:26} {[e.get('value') for e in held['value']]}")
    print("provisional:", len(run.get("provisional") or []), "| run:", run["id"])
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
