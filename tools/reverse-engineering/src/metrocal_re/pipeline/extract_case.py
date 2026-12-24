"""Extraccion de una semilla de calibracion desde un libro ya llenado.

El sistema anterior (el ERP de referencia) volcaba los datos de cada servicio
en una copia del libro de Excel. Este modulo hace el camino inverso: dado uno
de esos libros, lee **solo las celdas de entrada** del metodo y produce una
semilla JSON con las mismas entradas que acepta la plataforma, para poder
re-ejecutar servicios historicos contra cualquier version del metodo y
comparar resultados entre versiones.

Reglas no negociables:

- Una celda vacia es un dato **ausente**, jamas un cero.
- Ningun tipo se convierte en silencio: un tipo inesperado detiene la
  extraccion con un error explicito, para registrarlo antes de decidir.
- Las semillas contienen datos reales de clientes: viven fuera del control de
  versiones (``references/``) y nunca se versionan ni se extraen de ahi.

El mapa de entradas (variable -> hoja y celda) se toma de la exportacion de
una ejecucion de la plataforma, que conserva la coordenada original de cada
variable. Asi el extractor sigue siendo valido aunque el metodo evolucione:
basta regenerar el mapa con una exportacion de la version vigente.
"""

from __future__ import annotations

import argparse
import json
import re
import unicodedata
from dataclasses import dataclass
from pathlib import Path
from typing import Any

from openpyxl import load_workbook
from openpyxl.worksheet.worksheet import Worksheet

from metrocal_re.evidence import sha256_of

_RANGE = re.compile(r"^([A-Z]+\d+):([A-Z]+\d+)$")


@dataclass(frozen=True, slots=True)
class InputCell:
    """Una entrada del metodo con su coordenada en el libro."""

    key: str
    sheet: str
    cell: str
    kind: str


def load_input_map(export_path: Path) -> list[InputCell]:
    """Lee el mapa de entradas desde una exportacion de la plataforma."""
    document = json.loads(export_path.read_text())
    export = document.get("export", document)
    cells: list[InputCell] = []
    for value in export["values"]:
        if value.get("role") != "input":
            continue
        cells.append(
            InputCell(
                key=value["key"],
                sheet=value["sheet"],
                cell=value["cell"],
                kind=value["value"]["kind"],
            )
        )
    if not cells:
        raise SystemExit("la exportacion no contiene entradas: mapa invalido")
    return cells


def engine_value(raw: Any, key: str, cell: str) -> dict[str, Any]:
    """Convierte el valor crudo de una celda al valor del motor.

    Vacio -> ausente. Tipos no previstos detienen la extraccion: se registra
    la celda y se decide con Metrocal, nunca se adivina.
    """
    if raw is None or (isinstance(raw, str) and raw.strip() == ""):
        return {"kind": "missing"}
    if isinstance(raw, bool):
        raise SystemExit(f"celda {cell} ({key}): booleano inesperado; registrar antes de decidir")
    if isinstance(raw, int | float):
        return {"kind": "number", "value": float(raw)}
    if isinstance(raw, str):
        return {"kind": "text", "value": raw.strip()}
    raise SystemExit(
        f"celda {cell} ({key}): tipo no previsto {type(raw).__name__}; registrar antes de decidir"
    )


def read_input(sheet: Worksheet, entry: InputCell) -> dict[str, Any]:
    """Lee una entrada escalar o un rango (array) del libro."""
    match = _RANGE.match(entry.cell)
    if match is None:
        return engine_value(sheet[entry.cell].value, entry.key, entry.cell)
    rows = sheet[entry.cell]
    values = [engine_value(cell.value, entry.key, cell.coordinate) for row in rows for cell in row]
    return {"kind": "array", "value": values}


def normalized(name: str) -> str:
    """Nombre de hoja comparable: sin acentos ni mayusculas."""
    folded = unicodedata.normalize("NFKD", name)
    return "".join(c for c in folded if not unicodedata.combining(c)).casefold()


def extract_seed(workbook_path: Path, input_map: list[InputCell], seed_name: str) -> dict[str, Any]:
    """Extrae la semilla completa de un libro llenado."""
    # data_only lee el valor almacenado; en celdas de ENTRADA ese valor es el
    # literal escrito, no un calculo, asi que no depende de recalculos.
    workbook = load_workbook(workbook_path, data_only=True)
    sheets = {normalized(title): title for title in workbook.sheetnames}
    inputs: dict[str, Any] = {}
    for entry in input_map:
        title = sheets.get(normalized(entry.sheet))
        if title is None:
            raise SystemExit(f"el libro no tiene la hoja «{entry.sheet}» que exige el mapa")
        inputs[entry.key] = read_input(workbook[title], entry)
    workbook.close()
    return {
        "schema": "metrocal/seed-case/1",
        "seed": seed_name,
        "method_code": "NI-MCIT-B-01",
        "source": {
            "workbook": workbook_path.name,
            "sha256": sha256_of(workbook_path),
        },
        "inputs": inputs,
    }


def main() -> int:
    """Punto de entrada de linea de ordenes."""
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("workbooks", nargs="+", type=Path, help="libros .xlsx llenados")
    parser.add_argument(
        "--map",
        type=Path,
        default=Path(__file__).resolve().parents[3]
        / "outputs/NI-MCIT-B-01/validation-cases/caso-01-base-3-puntos-g.json",
        help="exportacion de la plataforma de la que tomar el mapa de entradas",
    )
    parser.add_argument("--out", type=Path, required=True, help="directorio de semillas")
    arguments = parser.parse_args()

    input_map = load_input_map(arguments.map)
    arguments.out.mkdir(parents=True, exist_ok=True)
    for workbook_path in arguments.workbooks:
        seed = extract_seed(workbook_path, input_map, workbook_path.stem)
        target = arguments.out / f"{workbook_path.stem}.seed.json"
        target.write_text(json.dumps(seed, indent=2, ensure_ascii=False) + "\n")
        print(f"{workbook_path.name} -> {target} ({len(seed['inputs'])} entradas)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
