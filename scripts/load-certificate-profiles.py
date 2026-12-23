#!/usr/bin/env python3
"""Carga los 5 perfiles de certificado de NI-MCIT-B-01 con el formato real.

Reconstruye los perfiles (+ONA_kg, +ONA_lb_kg, +ONA_kg_lb, -ONA_kg,
-ONA_lb_kg) con la estructura del certificado emitido por el laboratorio:
identificación, tabla de resultados de 6 columnas, condiciones ambientales,
textos de método e incertidumbre, patrones utilizados y observaciones.

Idempotente: PUT sobre la versión en borrador. El renderizador imprime
SIEMPRE la marca de BORRADOR; la emisión oficial corresponde a Metrocal.

Uso:
  LOGIN_EMAIL=metrologo@metrocal.local LOGIN_PASSWORD=... \
      python3 scripts/load-certificate-profiles.py
"""

from __future__ import annotations

import json
import os
import sys
import time
import urllib.error
import urllib.request

BASE = os.environ.get("BASE_URL", "http://localhost:8080/api")
COOKIE: dict[str, str] = {}


def call(path: str, payload=None, method: str | None = None):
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
                time.sleep(1.5 * (attempt + 1))
                continue
            print(f"ERROR {path}: {error.code} {error.read().decode(errors='replace')}",
                  file=sys.stderr)
            raise SystemExit(1)
    raise SystemExit("limite de tasa persistente")


# Nota visible en todo borrador: las reglas de presentacion tomadas del
# sistema en produccion quedan declaradas hasta su ratificacion.
DRAFT_NOTE = (
    "La incertidumbre expandida impresa es la mayor entre la calculada y la "
    "CMC del punto (regla del sistema en producción de Metrocal, pendiente de "
    "ratificación expresa); el valor calculado íntegro queda en la traza de "
    "la ejecución. Este borrador no declara alcance de acreditación."
)


def blocks(second_table: bool, second_title: str) -> list[dict]:
    """Bloques del certificado real, en su orden."""
    result: list[dict] = [
        {"type": "identification"},
        {
            "type": "results_real",
            "title": "Tabla de resultados de calibración",
            "decimals_base": "decim",
        },
    ]
    if second_table:
        result.append(
            {
                "type": "results_real",
                "rows": "secundaria",
                "title": second_title,
                "decimals_base": "decim",
            }
        )
    result.extend(
        [
            {"type": "environment"},
            {"type": "method_text"},
            {"type": "uncertainty_text"},
            {"type": "patterns_table"},
            {"type": "observations"},
            {"type": "note", "title": "Borrador", "text": DRAFT_NOTE},
        ]
    )
    return result


PROFILES = [
    ("+ONA_kg", "Certificado (borrador) +ONA_kg", False, ""),
    ("+ONA_lb_kg", "Certificado (borrador) +ONA_lb&kg", True,
     "Resultados de calibración en la segunda unidad"),
    ("+ONA_kg_lb", "Certificado (borrador) +ONA_kg&lb", True,
     "Resultados de calibración en la segunda unidad"),
    ("-ONA_kg", "Certificado (borrador) -ONA_kg", False, ""),
    ("-ONA_lb_kg", "Certificado (borrador) -ONA_lb&kg", True,
     "Resultados de calibración en la segunda unidad"),
]


def main() -> int:
    email = os.environ.get("LOGIN_EMAIL", "metrologo@metrocal.local")
    password = os.environ.get("LOGIN_PASSWORD") or os.environ.get("DEMO_PASSWORD")
    if not password:
        raise SystemExit("defina LOGIN_PASSWORD o DEMO_PASSWORD")
    call("/v1/auth/login", {"email": email, "password": password})

    versions = call("/v1/methods/NI-MCIT-B-01/versions")["items"]
    label = os.environ.get("VERSION_LABEL", "fase2c-v1")
    version_id = next(v["id"] for v in versions if v["label"] == label)

    for name, title, second, second_title in PROFILES:
        call(
            f"/v1/versions/{version_id}/certificate-profiles",
            {"name": name, "title": title, "blocks": blocks(second, second_title)},
            method="PUT",
        )
        print(f"perfil {name} actualizado")
    print("5 perfiles con el formato real cargados (borrador siempre visible)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
