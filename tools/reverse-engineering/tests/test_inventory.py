"""Inventario de formulas sobre un libro generado en la propia prueba.

No se usan archivos reales de Metrocal: el fixture se construye con openpyxl.
"""

from __future__ import annotations

import json
from pathlib import Path

import pytest
from openpyxl import Workbook

from metrocal_re.inventory import build_inventory, write_inventory


@pytest.fixture
def workbook(tmp_path: Path) -> Path:
    workbook = Workbook()
    hoja = workbook.active
    hoja.title = "Mediciones"
    hoja["A1"] = 10.0
    hoja["A2"] = 12.0
    hoja["B1"] = "=A1*2"
    hoja["B2"] = "=A2*2"
    hoja["C1"] = "=SUMA(B1:B2)"

    resumen = workbook.create_sheet("Resumen")
    resumen["A1"] = "=Mediciones!C1/2"

    ruta = tmp_path / "workbook.xlsx"
    workbook.save(ruta)
    return ruta


def test_inventories_every_formula(workbook: Path) -> None:
    inventario = build_inventory(workbook)

    assert inventario.sheets == ["Mediciones", "Resumen"]
    assert inventario.formula_count == 4
    celdas = {(f.sheet, f.cell) for f in inventario.formulas}
    assert ("Mediciones", "B1") in celdas
    assert ("Resumen", "A1") in celdas


def test_resolves_the_references_of_each_formula(workbook: Path) -> None:
    inventario = build_inventory(workbook)
    por_celda = {(f.sheet, f.cell): f.references for f in inventario.formulas}

    assert por_celda[("Mediciones", "C1")] == ["B1:B2"]
    assert por_celda[("Resumen", "A1")] == ["Mediciones!C1"]


def test_detects_repeated_formulas_without_normalizing(workbook: Path) -> None:
    # `=A1*2` y `=A2*2` son textualmente distintas: la normalizacion de
    # algoritmos repetidos es un paso de analisis posterior, no automatico.
    inventario = build_inventory(workbook)
    assert inventario.shared_formulas() == []


def test_writes_the_inventory_as_json(workbook: Path, tmp_path: Path) -> None:
    salida = tmp_path / "out" / "inventario.json"
    write_inventory(build_inventory(workbook), salida)

    datos = json.loads(salida.read_text(encoding="utf-8"))
    assert datos["schema"] == "metrocal/formula-inventory/1"
    assert datos["formula_count"] == 4


def test_fails_when_the_workbook_does_not_exist(tmp_path: Path) -> None:
    with pytest.raises(FileNotFoundError):
        build_inventory(tmp_path / "inexistente.xlsx")
