"""Materializacion automatica de rangos estaticos como tablas de referencia.

Un rango cuyo contenido es exclusivamente valores literales del libro (la
tabla de factores de cobertura, las matrices de correccion) puede convertirse
en una tabla de referencia del motor **con sus valores reales**, y las
busquedas sobre el (`INDEX`, `VLOOKUP`, `HLOOKUP`, `MATCH`) pasan a ser
traducibles.

Un rango que contenga una sola formula NO se materializa: seria congelar un
resultado calculado como si fuera un dato.
"""

from __future__ import annotations

import re
from dataclasses import dataclass
from typing import Any

from metrocal_re.formula.ast import FunctionCall, Node, Reference
from metrocal_re.formula.parser import parse
from metrocal_re.formula.translate import (
    CellReferenceError,
    column_index,
    column_letter,
    parse_cell,
)
from metrocal_re.ooxml.xlsx import WorkbookExtraction
from metrocal_re.pipeline.translate_dsl import sanitize_identifier

#: Funciones cuyo segundo (o primer) argumento de rango es una busqueda.
LOOKUP_FUNCTIONS = frozenset({"VLOOKUP", "HLOOKUP", "INDEX", "MATCH"})

#: Tamano maximo de un rango materializable automaticamente.
MAX_CELLS = 2_000

#: Hojas cuyos valores no se materializan jamas: datos personales.
PRIVATE_SHEETS = frozenset({"BD Clientes"})


@dataclass
class MaterializedRange:
    """Tabla de referencia construida desde un rango estatico."""

    engine_name: str
    sheet: str
    ref: str
    columns: list[str]
    rows: list[list[object]]
    #: `True` si la tabla representa el rango transpuesto (para HLOOKUP).
    transposed: bool
    #: Se descarto una primera fila de etiquetas de texto.
    label_row_dropped: bool = False


def _collect_lookup_ranges(node: Node, sheet: str, found: set[tuple[str, str, bool]]) -> None:
    """Rangos usados como area de busqueda, con la marca de transposicion."""
    if isinstance(node, FunctionCall):
        if node.name in LOOKUP_FUNCTIONS:
            position = 0 if node.name == "INDEX" else 1
            target = node.arguments[position] if len(node.arguments) > position else None
            if isinstance(target, Reference) and target.end is not None:
                target_sheet = target.sheet or sheet
                normalized = (
                    f"{target.start.replace('$', '').upper()}:{target.end.replace('$', '').upper()}"
                )
                found.add((target_sheet, normalized, node.name == "HLOOKUP"))
        for argument in node.arguments:
            if argument is not None:
                _collect_lookup_ranges(argument, sheet, found)
        return
    for attribute in ("operand", "left", "right"):
        child = getattr(node, attribute, None)
        if child is not None:
            _collect_lookup_ranges(child, sheet, found)


def _drop_label_row(grid: list[list[object]]) -> tuple[list[list[object]], bool]:
    """Descarta una primera fila de etiquetas de texto, si existe.

    Algunos rangos de busqueda del original incluyen su fila de titulos (por
    ejemplo `E69:Y70`, cuya primera pareja transpuesta es `("neff", "k")`).
    Excel la ignora en la busqueda aproximada; el motor valida el orden de la
    columna clave, asi que la fila de etiquetas se descarta y queda anotada en
    la procedencia. Solo se descarta cuando la primera fila es toda texto y la
    columna clave restante contiene valores no textuales: una tabla con claves
    de texto legitimas no se toca.
    """
    if len(grid) < 2:
        return grid, False
    first_is_text = all(isinstance(cell, str) for cell in grid[0])
    rest_keys_not_text = any(
        row and not isinstance(row[0], str) and row[0] is not None for row in grid[1:]
    )
    if first_is_text and rest_keys_not_text:
        return grid[1:], True
    return grid, False


def discover_static_ranges(
    formulas: list[dict[str, Any]],
    workbook: WorkbookExtraction,
) -> dict[tuple[str, str], MaterializedRange]:
    """Encuentra los rangos de busqueda materializables y construye sus tablas.

    Devuelve un mapa (hoja, rango normalizado) -> tabla materializada.
    """
    literal_values: dict[tuple[str, str], object] = {
        (value.sheet, value.cell): value.value for value in workbook.values
    }
    formula_cells = {(item["sheet"], item["cell"]) for item in formulas}

    candidates: set[tuple[str, str, bool]] = set()
    for item in formulas:
        parsed = parse(item["expanded"])
        if parsed.resolved and parsed.root is not None:
            _collect_lookup_ranges(parsed.root, item["sheet"], candidates)

    result: dict[tuple[str, str], MaterializedRange] = {}
    for sheet, normalized, transposed in sorted(candidates):
        if sheet in PRIVATE_SHEETS:
            continue
        start, _, end = normalized.partition(":")
        try:
            first = parse_cell(start)
            last = parse_cell(end)
        except CellReferenceError:
            continue
        col0, col1 = sorted((first.column, last.column))
        row0, row1 = sorted((first.row, last.row))
        if (col1 - col0 + 1) * (row1 - row0 + 1) > MAX_CELLS:
            continue

        grid: list[list[object]] = []
        static = True
        for row in range(row0, row1 + 1):
            cells: list[object] = []
            for column in range(col0, col1 + 1):
                coordinate = f"{column_letter(column)}{row}"
                if (sheet, coordinate) in formula_cells:
                    # Contiene una formula: materializarlo congelaria un
                    # resultado calculado como si fuera un dato.
                    static = False
                    break
                held = literal_values.get((sheet, coordinate))
                # Las fechas del libro se materializan como texto ISO, igual
                # que en el catalogo de patrones.
                if hasattr(held, "isoformat"):
                    held = held.isoformat()
                cells.append(held)
            if not static:
                break
            grid.append(cells)
        if not static or not grid:
            continue
        if all(cell is None for row in grid for cell in row):
            continue

        if transposed:
            grid = [list(row) for row in zip(*grid, strict=True)]
        grid, label_row_dropped = _drop_label_row(grid)

        width = len(grid[0]) if grid else 0
        engine_name = sanitize_identifier(f"rng_{sheet}_{normalized.replace(':', '_')}")
        result[(sheet, normalized)] = MaterializedRange(
            engine_name=engine_name,
            sheet=sheet,
            ref=normalized,
            columns=[f"c{i}" for i in range(1, width + 1)],
            rows=grid,
            transposed=transposed,
            label_row_dropped=label_row_dropped,
        )
    return result


_NAME_RANGE = re.compile(
    r"^'?(?P<sheet>[^'!]+)'?!\$?(?P<c0>[A-Z]{1,3})\$?(?P<r0>\d+)"
    r"(?::\$?(?P<c1>[A-Z]{1,3})\$?(?P<r1>\d+))?$"
)


def discover_named_ranges(
    defined_names: list[dict[str, Any]],
    workbook: WorkbookExtraction,
    formulas: list[dict[str, Any]],
) -> dict[str, MaterializedRange]:
    """Materializa los nombres definidos que apuntan a rangos estaticos.

    Los vectores horizontales (una sola fila, como `deltaT`) se transponen,
    de modo que `coincidir` pueda buscar sobre su unica columna.
    """
    literal_values: dict[tuple[str, str], object] = {
        (value.sheet, value.cell): value.value for value in workbook.values
    }
    formula_cells = {(item["sheet"], item["cell"]) for item in formulas}

    result: dict[str, MaterializedRange] = {}
    for entry in defined_names:
        name = (entry.get("attributes") or {}).get("name", "")
        definition = (entry.get("definition") or "").strip().lstrip("=")
        match = _NAME_RANGE.match(definition)
        if not name or match is None:
            continue
        sheet = match.group("sheet")
        if sheet in PRIVATE_SHEETS:
            continue
        col0 = column_index(match.group("c0"))
        row0 = int(match.group("r0"))
        col1 = column_index(match.group("c1") or match.group("c0"))
        row1 = int(match.group("r1") or match.group("r0"))
        col0, col1 = sorted((col0, col1))
        row0, row1 = sorted((row0, row1))
        if (col1 - col0 + 1) * (row1 - row0 + 1) > MAX_CELLS:
            continue

        grid: list[list[object]] = []
        static = True
        for row in range(row0, row1 + 1):
            cells: list[object] = []
            for column in range(col0, col1 + 1):
                coordinate = f"{column_letter(column)}{row}"
                if (sheet, coordinate) in formula_cells:
                    static = False
                    break
                named_value = literal_values.get((sheet, coordinate))
                if hasattr(named_value, "isoformat"):
                    named_value = named_value.isoformat()
                cells.append(named_value)
            if not static:
                break
            grid.append(cells)
        if not static or not grid:
            continue
        if all(cell is None for row in grid for cell in row):
            continue

        transposed = len(grid) == 1 and len(grid[0]) > 1
        if transposed:
            grid = [[cell] for cell in grid[0]]

        width = len(grid[0]) if grid else 0
        result[name] = MaterializedRange(
            engine_name=sanitize_identifier(f"nombre_{name}"),
            sheet=sheet,
            ref=f"{column_letter(col0)}{row0}:{column_letter(col1)}{row1}",
            columns=[f"c{i}" for i in range(1, width + 1)],
            rows=grid,
            transposed=transposed,
        )
    return result
