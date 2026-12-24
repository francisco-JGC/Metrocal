#!/usr/bin/env python3
"""Genera semillas desde la base de datos del sistema anterior (refdb).

Para cada servicio B-01 completo y certificado, traduce los datos capturados
a las entradas del metodo, con el MISMO mapeo que usaba el ERP al escribir el
libro de Excel (ni-mcit-b-01.service.ts de las referencias):

- punto N de linealidad -> fila 23+N (la fila 23 es el punto cero fijo de la
  plantilla, 0.0/0.0); composicion del punto N -> columna propia del punto;
- repetibilidad: numero de punto + 5 lecturas; excentricidad igual;
- ambiente: iniciales/finales tal como se capturaron (incluidos los ceros que
  enviaba la app movil: son lo que el Excel recibio, no se corrigen aqui);
- `empuje__codigo`: lista de codigos DISTINTOS en orden de primera aparicion
  (la plataforma la recibe explicita; el Excel la calcula y ahi vive la
  divergencia documentada del caso-03);
- celda vacia o texto vacio -> dato ausente, jamas cero.

Las semillas llevan datos reales de clientes: quedan en `references/seeds/`
y nunca se versionan.
"""

from __future__ import annotations

import argparse
import json
import re
import subprocess
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[1]

QUERY = """
select json_agg(row_to_json(t)) from (
  select m.id, m.record_index, m.certificate_code, m.created_at::text,
         e.unit, e.resolution,
         env.cycles, env.equipment_used,
         lt.linearity_test,
         rt."pointNumber" as rep_point, rt.repeatability_test,
         ec."pointNumber" as ecc_point, ec.eccentricity_test,
         dp.show_additional_table
  from "NI_MCIT_B_01" m
  join "EquipmentInformationNI_MCIT_B_01" e on e.id = m."equipmentInformationId"
  join "environmental_conditions_NI_MCIT_B_01" env on env.id = m."environmentalConditionsId"
  join "linearity_test_NI_MCIT_B_01" lt on lt.id = m."linearityTestId"
  join "repeatability_test_NI_MCIT_B_01" rt on rt.id = m."repeatabilityTestId"
  join "eccentricity_test_NI_MCIT_B_01" ec on ec.id = m."eccentricityTestId"
  join "description_pattern_NI_MCIT_B_01" dp on dp.id = m."descriptionPatternId"
  where coalesce(m.certificate_code, '') <> ''
    and coalesce(e.unit, '') <> ''
    and jsonb_array_length(lt.linearity_test) > 0
  order by m.id desc
  limit %(limit)s
) t
"""


def fetch(limit: int) -> list[dict[str, Any]]:
    """Lee los servicios completos desde el contenedor refdb."""
    result = subprocess.run(
        ["docker", "exec", "metrocal-refdb", "psql", "-U", "postgres", "-d", "refdb",
         "-tAc", QUERY % {"limit": limit}],
        capture_output=True, text=True, check=True,
    )
    return json.loads(result.stdout)


def number(raw: Any) -> dict[str, Any]:
    """Valor numerico del motor; vacio o nulo es ausente, jamas cero."""
    if raw is None or (isinstance(raw, str) and raw.strip() == ""):
        return {"kind": "missing"}
    return {"kind": "number", "value": float(raw)}


def text(raw: Any) -> dict[str, Any]:
    if raw is None or str(raw).strip() == "":
        return {"kind": "missing"}
    return {"kind": "text", "value": str(raw)}


def array(values: list[dict[str, Any]]) -> dict[str, Any]:
    return {"kind": "array", "value": values}


def seed_inputs(service: dict[str, Any]) -> dict[str, Any]:
    """Traduce un servicio de la base real a las entradas del metodo."""
    inputs: dict[str, Any] = {}

    # Identificacion: unidad y resolucion (C15/C40/C16 del libro).
    inputs["UnidadEscala"] = text(service["unit"])
    inputs["UnidadPatron"] = text(service["unit"])
    inputs["c_calibracion_c16"] = number(service["resolution"])

    # Ambiente (General I6..I17 + termohigrometro I4), tal como se capturo.
    cycles = service["cycles"] or {}
    for key, cell in (("ta", ("c_general_i6", "c_general_i7")),
                      ("hr", ("c_general_i11", "c_general_i12")),
                      ("hPa", ("c_general_i16", "c_general_i17"))):
        reading = cycles.get(key) or {}
        inputs[cell[0]] = number(reading.get("initial"))
        inputs[cell[1]] = number(reading.get("end"))
    inputs["c_general_i4"] = text(service["equipment_used"])

    # Linealidad: fila 23 = punto cero de la plantilla; punto N = indice N.
    indication = [number(0.0)] + [{"kind": "missing"}] * 10
    no_load = [number(0.0)] + [{"kind": "missing"}] * 10
    distinct: list[str] = []
    for row in service["linearity_test"]:
        point = int(row["point"])
        if not 1 <= point <= 10:
            raise SystemExit(f"servicio {service['id']}: punto {point} fuera de 1..10")
        indication[point] = number(row["indicationIL"])
        no_load[point] = number(row["noLoadInfdication"])
        codes = [str(code) for code in (row.get("pointsComposition") or []) if str(code).strip()]
        inputs[f"comp_punto_{point}__codigo"] = array([text(code) for code in codes])
        for code in codes:
            if code not in distinct:
                distinct.append(code)
    for point in range(1, 11):
        inputs.setdefault(f"comp_punto_{point}__codigo", array([]))
    inputs["linealidad__indicacion"] = array(indication)
    inputs["linealidad__sin_carga"] = array(no_load)
    inputs["empuje__codigo"] = array([text(code) for code in distinct])

    # Repetibilidad (C37 + E40:F44) y excentricidad (C48 + E51:F55). El area
    # fisica del libro siempre tiene 5 filas: un servicio con menos lecturas
    # deja las demas celdas VACIAS (ausentes), nunca en cero. Se rellena a 5
    # para representar el area completa, igual que hace el asistente web.
    def padded(rows: list[dict[str, Any]], field: str) -> dict[str, Any]:
        cells = [number(row[field]) for row in rows[:5]]
        cells += [{"kind": "missing"}] * (5 - len(cells))
        return array(cells)

    inputs["PuntoRep"] = number(service["rep_point"])
    inputs["repetibilidad__indicacion"] = padded(service["repeatability_test"], "indicationIL")
    inputs["repetibilidad__sin_carga"] = padded(service["repeatability_test"], "noLoadInfdication")
    inputs["PuntoEcc"] = number(service["ecc_point"])
    inputs["excentricidad__indicacion"] = padded(service["eccentricity_test"], "indicationIL")
    inputs["excentricidad__sin_carga"] = padded(service["eccentricity_test"], "noLoadInfdication")

    # Cierre: tabla de conversion y constante de la plantilla (kU(E) E6=0).
    inputs["c_ku_e_w34"] = text(service["show_additional_table"])
    inputs["c_ku_e_e6"] = number(0.0)
    return inputs


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--limit", type=int, default=50)
    parser.add_argument("--out", type=Path, default=ROOT / "references/seeds")
    arguments = parser.parse_args()

    services = fetch(arguments.limit)
    arguments.out.mkdir(parents=True, exist_ok=True)
    for service in services:
        code = re.sub(r"[^A-Za-z0-9-]+", "-", service["certificate_code"] or "")
        name = f"refdb-{service['id']:04d}-{code}".strip("-")
        seed = {
            "schema": "metrocal/seed-case/1",
            "seed": name,
            "method_code": "NI-MCIT-B-01",
            "source": {
                "database": "refdb (sistema anterior)",
                "service_id": service["id"],
                "certificate_code": service["certificate_code"],
                "captured_at": service["created_at"],
            },
            "inputs": seed_inputs(service),
        }
        (arguments.out / f"{name}.seed.json").write_text(
            json.dumps(seed, indent=2, ensure_ascii=False) + "\n")
    print(f"{len(services)} semillas en {arguments.out}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
