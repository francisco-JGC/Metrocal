"""Inventario de formulas de un libro de Excel.

Produce la evidencia base de la fase 1: que formulas existen, donde estan, a
que celdas referencian y cuales se repiten. El inventario NO interpreta la
semantica metrologica: eso requiere revision de un responsable de Metrocal.
"""

from __future__ import annotations

import json
from collections import Counter
from collections.abc import Iterator
from dataclasses import asdict, dataclass, field
from pathlib import Path
from typing import Any

from openpyxl import load_workbook

from metrocal_re.references import CellReference, extract_references


@dataclass(frozen=True, slots=True)
class FormulaEntry:
    """Una formula encontrada en el libro."""

    sheet: str
    cell: str
    formula: str
    references: list[str]

    def to_dict(self) -> dict[str, Any]:
        """Representacion serializable."""
        return asdict(self)


@dataclass(slots=True)
class WorkbookInventory:
    """Inventario completo de un libro."""

    source: str
    sheets: list[str] = field(default_factory=list)
    formulas: list[FormulaEntry] = field(default_factory=list)
    defined_names: list[str] = field(default_factory=list)

    @property
    def formula_count(self) -> int:
        """Numero total de formulas."""
        return len(self.formulas)

    def shared_formulas(self, minimum: int = 2) -> list[tuple[str, int]]:
        """Formulas repetidas, de la mas frecuente a la menos frecuente.

        Es el insumo para normalizar algoritmos repetidos en una sola regla
        versionada en lugar de duplicar logica por celda.
        """
        counter = Counter(entry.formula for entry in self.formulas)
        repeated = [(formula, count) for formula, count in counter.items() if count >= minimum]
        repeated.sort(key=lambda item: (-item[1], item[0]))
        return repeated

    def to_dict(self) -> dict[str, Any]:
        """Representacion serializable del inventario."""
        return {
            "schema": "metrocal/formula-inventory/1",
            "source": self.source,
            "sheets": self.sheets,
            "defined_names": self.defined_names,
            "formula_count": self.formula_count,
            "shared_formula_groups": len(self.shared_formulas()),
            "formulas": [entry.to_dict() for entry in self.formulas],
        }


def _iter_formula_cells(workbook: Any) -> Iterator[tuple[str, str, str]]:
    """Recorre las celdas que contienen formulas."""
    for sheet_name in workbook.sheetnames:
        worksheet = workbook[sheet_name]
        for row in worksheet.iter_rows():
            for cell in row:
                value = cell.value
                if isinstance(value, str) and value.startswith("="):
                    yield sheet_name, cell.coordinate, value


def build_inventory(path: Path) -> WorkbookInventory:
    """Construye el inventario de formulas de un libro.

    Se abre en modo `data_only=False` para leer las formulas y no los valores
    almacenados en cache: un valor en cache **no** es un resultado recalculado
    ni aprobado.

    Raises:
        FileNotFoundError: si el libro no existe.
    """
    if not path.is_file():
        raise FileNotFoundError(f"no existe el libro: {path}")

    workbook = load_workbook(filename=path, data_only=False, read_only=True)
    try:
        inventory = WorkbookInventory(source=path.name, sheets=list(workbook.sheetnames))

        for sheet, coordinate, formula in _iter_formula_cells(workbook):
            references: list[CellReference] = extract_references(formula)
            inventory.formulas.append(
                FormulaEntry(
                    sheet=sheet,
                    cell=coordinate,
                    formula=formula,
                    references=[ref.normalized() for ref in references],
                )
            )

        inventory.defined_names = sorted(workbook.defined_names.keys())
        return inventory
    finally:
        workbook.close()


def write_inventory(inventory: WorkbookInventory, output: Path) -> None:
    """Escribe el inventario en JSON."""
    output.parent.mkdir(parents=True, exist_ok=True)
    output.write_text(
        json.dumps(inventory.to_dict(), indent=2, ensure_ascii=False) + "\n",
        encoding="utf-8",
    )
