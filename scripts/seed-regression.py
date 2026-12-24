#!/usr/bin/env python3
"""Regresion por semillas: re-ejecuta servicios historicos contra el motor.

Cada semilla (`*.seed.json`, extraida de un libro llenado por el sistema
anterior con `metrocal_re.pipeline.extract_case`) se ejecuta contra una o mas
versiones del metodo:

- con UNA version, compara contra la linea base guardada de esa version (y la
  crea si no existe todavia);
- con DOS O MAS versiones, compara las ejecuciones entre si, para medir el
  efecto de un cambio de regla antes de adoptarlo.

Solo se comparan valores calculados (intermedios y resultados); las entradas
son las de la semilla. La igualdad numerica es exacta: el motor es
determinista y cualquier diferencia debe explicarse, nunca tolerarse en
silencio. Las semillas y lineas base contienen datos reales de clientes:
viven en `references/` y no se versionan.

Uso:
    python3 scripts/seed-regression.py --version fase2c-v1
    python3 scripts/seed-regression.py --version fase2c-v1 --version nueva-v2
"""

from __future__ import annotations

import argparse
import json
import os
import sys
import time
import urllib.error
import urllib.request
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[1]
BASE = os.environ.get("BASE_URL", "http://localhost:8080/api")
COOKIE: dict[str, str] = {}
COMPARED_ROLES = {"intermediate", "result"}


def call(path: str, payload: dict[str, Any] | None = None, method: str | None = None) -> Any:
    request = urllib.request.Request(
        BASE + path,
        data=None if payload is None else json.dumps(payload).encode(),
        method=method or ("POST" if payload is not None else "GET"),
        headers={"Content-Type": "application/json", **COOKIE},
    )
    time.sleep(0.1)
    for attempt in range(6):
        try:
            with urllib.request.urlopen(request) as response:
                for key, value in response.headers.items():
                    if key.lower() == "set-cookie" and "metrocal_session=" in value:
                        COOKIE["Cookie"] = value.split(";")[0]
                return json.loads(response.read() or b"null")
        except urllib.error.HTTPError as error:
            if error.code in (429, 503):
                time.sleep(1.5 * (attempt + 1))
                continue
            raise
    raise SystemExit("limite de tasa persistente")


def canonical(value: dict[str, Any]) -> Any:
    """Forma comparable de un valor del motor.

    En un array, la cola de elementos ausentes (o texto vacio, el "" que
    emiten las formulas del libro) se recorta: una semilla entrega el rango
    completo de celdas y una captura solo las filas usadas, pero ambas
    describen el mismo dato. Recortar la cola NO convierte ausencias en
    ceros: solo iguala las dos formas de decir «aqui no hay nada».
    """
    kind = value.get("kind")
    if kind == "number":
        return ("number", float(value["value"]))
    if kind == "array":
        items = [canonical(item) for item in value["value"]]
        while items and items[-1] in (("missing", None), ("text", "")):
            items.pop()
        return ("array", tuple(items))
    return (kind, value.get("value"))


def computed_values(export: dict[str, Any]) -> dict[str, Any]:
    return {
        item["key"]: canonical(item["value"])
        for item in export["values"]
        if item["role"] in COMPARED_ROLES
    }


def diff_exports(reference: dict[str, Any], candidate: dict[str, Any]) -> list[str]:
    """Diferencias entre dos exportaciones, descritas por variable."""
    expected = computed_values(reference)
    obtained = computed_values(candidate)
    lines = []
    for key in sorted(expected.keys() | obtained.keys()):
        if expected.get(key) != obtained.get(key):
            lines.append(
                f"  {key}: esperado={expected.get(key, '(ausente)')} "
                f"obtenido={obtained.get(key, '(ausente)')}"
            )
    return lines


class SeedRunError(RuntimeError):
    """La ejecucion de una semilla no termino en ok; se registra y se sigue."""

    def __init__(self, status: str, detail: Any) -> None:
        super().__init__(status)
        self.status = status
        self.detail = detail


def run_seed(seed: dict[str, Any], version_id: str) -> dict[str, Any]:
    run = call("/v1/runs/laboratory", {"version_id": version_id, "inputs": seed["inputs"]})
    if run["status"] != "ok":
        raise SeedRunError(run["status"], run.get("error_detail"))
    return call(f"/v1/runs/{run['id']}/export")


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--seeds", type=Path, default=ROOT / "references/seeds")
    parser.add_argument("--baselines", type=Path, default=ROOT / "references/seeds/baselines")
    parser.add_argument("--version", dest="versions", action="append", required=True,
                        help="etiqueta de version del metodo (repetible)")
    parser.add_argument("--method", default="NI-MCIT-B-01")
    arguments = parser.parse_args()

    email = os.environ.get("METROCAL_EMAIL", "metrologo@metrocal.local")
    password = os.environ.get("METROCAL_PASSWORD", "demo-metrocal-2026")
    call("/v1/auth/login", {"email": email, "password": password})

    versions = call(f"/v1/methods/{arguments.method}/versions")["items"]
    ids: dict[str, str] = {}
    for label in arguments.versions:
        matches = [v["id"] for v in versions if v["label"] == label]
        if not matches:
            raise SystemExit(f"no existe la version «{label}» del metodo {arguments.method}")
        ids[label] = matches[0]

    seed_paths = sorted(arguments.seeds.glob("*.seed.json"))
    if not seed_paths:
        raise SystemExit(f"sin semillas en {arguments.seeds}")

    failures = 0
    for seed_path in seed_paths:
        seed = json.loads(seed_path.read_text())
        try:
            exports = {label: run_seed(seed, vid) for label, vid in ids.items()}
        except SeedRunError as error:
            failures += 1
            print(f"{seed['seed']}: {error.status} — {json.dumps(error.detail, ensure_ascii=False)[:200]}")
            continue
        if len(ids) == 1:
            # Contra la linea base de esa version (se crea si no existe).
            (label, export), = exports.items()
            baseline_path = arguments.baselines / f"{seed['seed']}.{label}.json"
            if not baseline_path.exists():
                arguments.baselines.mkdir(parents=True, exist_ok=True)
                baseline_path.write_text(json.dumps(export, ensure_ascii=False))
                print(f"{seed['seed']} [{label}]: linea base creada")
                continue
            lines = diff_exports(json.loads(baseline_path.read_text()), export)
        else:
            first, *rest = arguments.versions
            lines = []
            for label in rest:
                for line in diff_exports(exports[first], exports[label]):
                    lines.append(f" [{first} vs {label}]{line}")
        if lines:
            failures += 1
            print(f"{seed['seed']}: {len(lines)} diferencias")
            print("\n".join(lines[:20]))
        else:
            print(f"{seed['seed']}: sin diferencias")
    return 1 if failures else 0


if __name__ == "__main__":
    sys.exit(main())
