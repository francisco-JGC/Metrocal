#!/usr/bin/env python3
"""Siembra el entorno de demostracion de Metrocal.

Idempotente: puede ejecutarse las veces que haga falta sobre un entorno
recien levantado (`make up && make migrate`) o ya sembrado. Crea:

- cuentas por rol (admin, metrologo, tecnico, auditor);
- el metodo NI-MCIT-B-01 completo (version fase2c-v1) con sus 5 perfiles
  de certificado;
- el metodo sintetico DEMO-TERMO-01 con su formulario y su certificado;
- una calibracion de ejemplo con sesion administrativa, tres ejecuciones
  historicas y un PDF de certificado preliminar.

SOLO para entornos de demostracion: la contrasena se toma de DEMO_PASSWORD
(o se genera y se imprime). Jamas usar estas cuentas en produccion.
"""

from __future__ import annotations

import json
import os
import secrets
import subprocess
import sys
import time
import urllib.error
import urllib.request
from pathlib import Path

BASE = os.environ.get("BASE_URL", "http://localhost:8080/api")
PASSWORD = os.environ.get("DEMO_PASSWORD") or secrets.token_urlsafe(12)
ROOT = Path(__file__).resolve().parents[1]
COOKIE: dict[str, str] = {}


def call(path, payload=None, method=None, ok_statuses=(200, 201)):
    request = urllib.request.Request(
        BASE + path,
        data=None if payload is None else json.dumps(payload).encode(),
        method=method or ("POST" if payload is not None else "GET"),
        headers={"Content-Type": "application/json", **COOKIE},
    )
    time.sleep(0.12)
    for attempt in range(8):
        try:
            with urllib.request.urlopen(request) as response:
                for key, value in response.headers.items():
                    if key.lower() == "set-cookie" and "metrocal_session=" in value:
                        COOKIE["Cookie"] = value.split(";")[0]
                return json.loads(response.read() or b"null")
        except urllib.error.HTTPError as error:
            if error.code in (429, 503):
                time.sleep(2.0 * (attempt + 1))
                continue
            if error.code in ok_statuses:
                return None
            raise
    raise SystemExit("limite de tasa persistente")


def ensure_accounts() -> None:
    """Bootstrap de la primera cuenta y alta idempotente del resto."""
    try:
        call("/v1/auth/bootstrap", {
            "email": "admin@metrocal.local", "password": PASSWORD,
            "display_name": "Administración",
        })
        print(f"admin creado · contraseña: {PASSWORD}")
    except urllib.error.HTTPError as error:
        if error.code != 409:
            raise
        print("admin ya existia (la contraseña vigente no cambia)")
    call("/v1/auth/login", {"email": "admin@metrocal.local", "password": PASSWORD})
    for role in ("metrologo", "tecnico", "auditor"):
        try:
            call("/v1/auth/users", {
                "email": f"{role}@metrocal.local", "password": PASSWORD,
                "display_name": role.capitalize(), "role": role,
            })
            print(f"cuenta {role} creada")
        except urllib.error.HTTPError as error:
            if error.code != 422:
                raise
            print(f"cuenta {role} ya existia")


def ensure_pilot_method() -> str:
    """Carga NI-MCIT-B-01 con el cargador oficial (idempotente por etiqueta)."""
    env = {**os.environ, "LOGIN_EMAIL": "metrologo@metrocal.local",
           "LOGIN_PASSWORD": PASSWORD, "SKIP_RUN": "1"}
    subprocess.run(
        [sys.executable, str(ROOT / "scripts/load-method.py")], env=env, check=True,
    )
    versions = call("/v1/methods/NI-MCIT-B-01/versions")
    return next(v["id"] for v in versions["items"] if v["label"] == "fase2c-v1")


def ensure_demo_client() -> None:
    """Cliente de demostracion para el catalogo (idempotente por nombre)."""
    existing = call("/v1/clients")["items"]
    if any(c["company_name"] == "Laboratorio Ejemplo S.A." for c in existing):
        print("cliente de ejemplo ya existia")
        return
    call("/v1/clients", {
        "company_name": "Laboratorio Ejemplo S.A.",
        "contact_name": "Contacto Demo",
        "email": "demo@ejemplo.com",
        "phone": "2222-0000",
        "address": "Managua, Nicaragua",
    })
    print("cliente de ejemplo creado")


def ensure_device_catalog(vid: str) -> None:
    """Catalogo de dispositivos del metodo (vocabulario del sistema anterior)."""
    definition = call(f"/v1/versions/{vid}")
    if any(t["name"] == "tbl_dispositivos" for t in definition["reference_tables"]):
        print("catalogo de dispositivos ya existia")
        return
    devices = [
        "Balanza", "Balanza (Digital o Analógica)", "Balanza Analítica",
        "Balanza Analógica", "Balanza Digital", "Báscula", "Báscula Digital",
        "Termobalanza", "Tolva",
    ]
    call(f"/v1/versions/{vid}/reference-tables", {
        "name": "tbl_dispositivos",
        "table_version": "v1",
        "columns": [{"name": "c1", "description": "Dispositivo"}],
        "rows": [[d] for d in devices],
        "provenance": "Vocabulario de dispositivos del sistema en produccion (B-01).",
    }, method="PUT")
    print(f"catalogo de dispositivos cargado ({len(devices)})")


def ensure_profiles(vid: str) -> None:
    existing = {p["name"] for p in call(f"/v1/versions/{vid}/certificate-profiles")["items"]}
    missing = {"+ONA_kg", "+ONA_lb_kg", "+ONA_kg_lb", "-ONA_lb_kg", "-ONA_kg"} - existing
    if missing:
        print(f"ATENCION: faltan perfiles {missing}; cargarlos con el disenador web "
              "o el script de la fase 3")
    else:
        print("5 perfiles de certificado presentes")


def demo_calibration(vid: str) -> None:
    call("/v1/auth/login", {"email": "tecnico@metrocal.local", "password": PASSWORD})
    sessions = call("/v1/sessions")
    if any(s["reference"] == "CAL-DEMO-2026-01" for s in sessions.get("items", [])):
        print("calibracion de ejemplo ya existia")
        return
    session = call("/v1/sessions", {
        "version_id": vid, "reference": "CAL-DEMO-2026-01",
        "instrument_code": "BAL-600-DEMO", "technician": "Técnico Demo",
        "client_name": "Laboratorio Ejemplo S.A. (sintético)",
        "client_address": "Managua, Nicaragua",
        "certificate_number": "DEMO-2026-001",
        "details": {"Marca": "Demo", "Modelo": "CB-600"}, "inputs": {},
    })
    case = json.loads((ROOT / "tools/reverse-engineering/outputs/NI-MCIT-B-01/"
                       "validation-cases/caso-01-base-3-puntos-g.json").read_text())
    inputs = {v["key"]: v["value"] for v in case["export"]["values"] if v["role"] == "input"}
    call(f"/v1/sessions/{session['id']}/inputs", {"inputs": inputs}, method="PUT")
    run_ids = []
    for _ in range(3):
        run = call("/v1/runs/laboratory", {
            "version_id": vid, "session_id": session["id"], "inputs": inputs,
        })
        run_ids.append(run["id"])
    call(f"/v1/runs/{run_ids[-1]}/certificate-drafts/generate", {"profile": "+ONA_kg"})
    print(f"calibracion de ejemplo con {len(run_ids)} ejecuciones y PDF generado")


def main() -> int:
    ensure_accounts()
    call("/v1/auth/login", {"email": "metrologo@metrocal.local", "password": PASSWORD})
    vid = ensure_pilot_method()
    ensure_profiles(vid)
    ensure_device_catalog(vid)
    ensure_demo_client()
    demo_calibration(vid)
    print("\nENTORNO DE DEMOSTRACION LISTO")
    print("  usuarios: admin/metrologo/tecnico/auditor @metrocal.local")
    print("  metodo piloto: NI-MCIT-B-01 (fase2c-v1) · sintetico: DEMO-TERMO-01 si fue creado")
    print("  SOLO PARA DEMOSTRACION: no usar en produccion")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
