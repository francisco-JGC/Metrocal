"""Resolucion de referencias estructuradas de tabla.

Una referencia como `tblBD_PatronMasa[[#This Row],[mpe]]` designa **una sola
celda**: la interseccion de la columna indicada con la fila de la formula.
Tratarla como la tabla entera produce dependencias falsas y, con ellas,
ciclos inexistentes. Este modulo la resuelve con precision.

Formas soportadas, que son las que aparecen en el piloto:

| Forma | Designa |
|---|---|
| `tbl[]` | todas las celdas de datos |
| `tbl[Columna]` | la columna de datos |
| `tbl[[ColA]:[ColB]]` | el bloque de columnas de datos |
| `tbl[[#This Row],[Col]]` | una celda: fila actual, columna indicada |
| `tbl[[#Headers],[Col]]` | la celda de encabezado |

La hoja de cada tabla **no viene en el inventario OOXML**. Se infiere y se
registra como tal, nunca se da por sabida.
"""

from __future__ import annotations

import re
from collections.abc import Callable
from dataclasses import dataclass, field

from metrocal_re.formula.translate import CellReferenceError, column_letter, parse_cell
from metrocal_re.ooxml.workbook import Table, WorkbookInventory

#: Trozos entre corchetes de una referencia estructurada.
_BRACKET = re.compile(r"\[([^\[\]]*)\]")

#: Especificadores especiales de OOXML.
_SPECIAL = {"#this row", "#headers", "#data", "#all", "#totals"}


@dataclass(frozen=True, slots=True)
class TableLayout:
    """Geometria de una tabla, con la procedencia de la hoja asignada."""

    name: str
    sheet: str
    sheet_evidence: str
    first_column: int
    last_column: int
    header_row: int
    first_data_row: int
    last_data_row: int
    columns: tuple[str, ...]

    def column_index(self, column_name: str) -> int | None:
        """Indice absoluto de columna para un nombre de columna de la tabla."""
        normalized = column_name.strip().lower()
        for offset, name in enumerate(self.columns):
            if name.strip().lower() == normalized:
                return self.first_column + offset
        return None


@dataclass
class TableResolution:
    """Celdas designadas por una referencia estructurada."""

    cells: list[str] = field(default_factory=list)
    reason: str | None = None


def _parse_ref_range(ref: str) -> tuple[int, int, int, int] | None:
    """Descompone `B14:T110` en (col0, fila0, col1, fila1)."""
    start, _, end = ref.partition(":")
    try:
        first = parse_cell(start)
        last = parse_cell(end or start)
    except CellReferenceError:
        return None
    return (
        min(first.column, last.column),
        min(first.row, last.row),
        max(first.column, last.column),
        max(first.row, last.row),
    )


def _covers(sqref: str, bounds: tuple[int, int, int, int]) -> bool:
    """Indica si alguna de las areas de `sqref` cae dentro de `bounds`."""
    col0, row0, col1, row1 = bounds
    for part in re.split(r"[\s,]+", sqref.strip()):
        if not part:
            continue
        try:
            cell = parse_cell(part.split(":")[0].replace("$", ""))
        except CellReferenceError:
            continue
        if col0 <= cell.column <= col1 and row0 <= cell.row <= row1:
            return True
    return False


def _sheets_by_defined_names(
    inventory: WorkbookInventory, bounds: tuple[int, int, int, int]
) -> set[str]:
    """Hojas cuyos nombres definidos apuntan dentro del rango de la tabla."""
    sheets: set[str] = set()
    for name in inventory.defined_names:
        definition = name.definition
        if "!" not in definition:
            continue
        sheet_part, _, cell_part = definition.rpartition("!")
        if _covers(cell_part, bounds):
            sheets.add(sheet_part.lstrip("=").strip("'").replace("''", "'"))
    return sheets


def _sheets_by_sheet_rules(
    inventory: WorkbookInventory, bounds: tuple[int, int, int, int]
) -> set[str]:
    """Hojas con validaciones o formatos condicionales sobre el rango."""
    sheets: set[str] = set()
    for sheet in inventory.sheets:
        for rule in list(sheet.validations) + list(sheet.conditional_formats):
            sqref = (rule.get("attributes") or {}).get("sqref") or rule.get("sqref") or ""
            if sqref and _covers(str(sqref), bounds):
                sheets.add(sheet.name)
                break
    return sheets


def infer_table_sheets(
    inventory: WorkbookInventory,
    authoritative: dict[str, str] | None = None,
) -> dict[str, TableLayout]:
    """Determina la hoja de cada tabla a partir de la evidencia disponible.

    Estrategia, en orden de fuerza probatoria:

    1. **Uso de `[#This Row]`**: esa referencia solo es valida si la formula
       esta en la misma hoja y dentro del rango de filas de la tabla. Es
       evidencia directa del propio libro.
    2. **Rango contenido en una sola hoja candidata**: si solo una hoja tiene
       formulas dentro del rango de la tabla.

    Las tablas que no alcanzan ninguna de las dos quedan sin hoja y se
    registran como no resueltas; no se les asigna una por conveniencia.
    """
    layouts: dict[str, TableLayout] = {}
    by_name: dict[str, Table] = {}
    for table in inventory.tables:
        key = table.display_name or table.name
        if key:
            by_name[key] = table

    # Evidencia 1: celdas que usan `[#This Row]` **de esa tabla concreta**.
    # No basta con que la formula mencione la tabla y contenga `#This Row` en
    # algun sitio: el especificador puede pertenecer a otra tabla distinta.
    patterns = {
        name: re.compile(re.escape(name) + r"\[\s*\[\s*#This Row\s*\]", re.IGNORECASE)
        for name in by_name
    }
    usage: dict[str, dict[str, list[int]]] = {name: {} for name in by_name}
    for cell in inventory.formulas:
        text = cell.literal or ""
        if "#This Row" not in text:
            continue
        for name, pattern in patterns.items():
            if not pattern.search(text):
                continue
            try:
                row = parse_cell(cell.cell).row
            except CellReferenceError:
                continue
            usage[name].setdefault(cell.sheet, []).append(row)

    for name, table in by_name.items():
        bounds = _parse_ref_range(table.ref)
        if bounds is None:
            continue
        col0, row0, col1, row1 = bounds

        sheet: str | None = None
        evidence = ""

        # Evidencia 0, la mas fuerte: la hoja declara la tabla en el propio
        # XLSX. Cuando se dispone del original no hay nada que inferir.
        if authoritative and name in authoritative:
            sheet = authoritative[name]
            evidence = "declarada por la hoja en el XLSX original"
            layouts[name] = TableLayout(
                name=name,
                sheet=sheet,
                sheet_evidence=evidence,
                first_column=col0,
                last_column=col1,
                header_row=row0,
                first_data_row=row0 + 1,
                last_data_row=row1,
                columns=table.columns,
            )
            continue

        candidates = usage.get(name) or {}
        inside = {s: [r for r in rows if row0 <= r <= row1] for s, rows in candidates.items()}
        inside = {s: rows for s, rows in inside.items() if rows}
        if len(inside) == 1:
            sheet = next(iter(inside))
            evidence = (
                f"uso de [#This Row] en {len(inside[sheet])} celdas de la hoja, "
                f"dentro del rango {table.ref}"
            )
        elif len(candidates) == 1:
            sheet = next(iter(candidates))
            evidence = f"uso de [#This Row] en la hoja (filas fuera del rango {table.ref})"

        # Evidencia 2: nombres definidos y reglas de hoja (validaciones o
        # formatos condicionales) que apuntan dentro del rango. Se exige que
        # **ambas** fuentes senalen la misma hoja unica: por separado, unas
        # coordenadas existen en cualquier hoja y no prueban nada.
        if sheet is None:
            by_names = _sheets_by_defined_names(inventory, bounds)
            by_rules = _sheets_by_sheet_rules(inventory, bounds)
            agreed = by_names & by_rules
            if len(agreed) == 1 and len(by_names) == 1 and len(by_rules) == 1:
                sheet = next(iter(agreed))
                evidence = (
                    "coincidencia de dos fuentes independientes: nombres definidos "
                    f"y reglas de hoja apuntan a {sheet!r} dentro de {table.ref}"
                )

        if sheet is None:
            continue

        layouts[name] = TableLayout(
            name=name,
            sheet=sheet,
            sheet_evidence=evidence,
            first_column=col0,
            last_column=col1,
            header_row=row0,
            first_data_row=row0 + 1,
            last_data_row=row1,
            columns=table.columns,
        )

    return layouts


def _specifiers(raw: str) -> list[str]:
    """Extrae los especificadores entre corchetes de la referencia."""
    _, _, body = raw.partition("[")
    body = body.rpartition("]")[0]
    if not body.strip():
        return []
    parts = _BRACKET.findall(body)
    if parts:
        return [p.strip() for p in parts]
    return [body.strip()]


def resolve_structured(
    raw: str,
    layout: TableLayout,
    current_row: int,
    node_id: Callable[[str, str], str],
) -> TableResolution:
    """Resuelve una referencia estructurada a celdas concretas."""
    specs = _specifiers(raw)
    lowered = [s.lower() for s in specs]
    columns = [s for s in specs if s.lower() not in _SPECIAL]

    # Rango de filas segun el especificador especial presente.
    if "#this row" in lowered:
        if not (layout.first_data_row <= current_row <= layout.last_data_row):
            return TableResolution(reason=f"[#This Row] fuera del rango de datos de {layout.name}")
        rows = [current_row]
    elif "#headers" in lowered:
        rows = [layout.header_row]
    elif "#all" in lowered:
        rows = list(range(layout.header_row, layout.last_data_row + 1))
    else:
        rows = list(range(layout.first_data_row, layout.last_data_row + 1))

    # Columnas: ninguna indicada significa la tabla completa.
    if not columns:
        cols = list(range(layout.first_column, layout.last_column + 1))
    elif len(columns) == 1:
        index = layout.column_index(columns[0])
        if index is None:
            return TableResolution(reason=f"columna {columns[0]!r} no existe en {layout.name}")
        cols = [index]
    else:
        # `[[ColA]:[ColB]]` es un bloque contiguo de columnas.
        first = layout.column_index(columns[0])
        last = layout.column_index(columns[-1])
        if first is None or last is None:
            missing = columns[0] if first is None else columns[-1]
            return TableResolution(reason=f"columna {missing!r} no existe en {layout.name}")
        cols = list(range(min(first, last), max(first, last) + 1))

    cells = [node_id(layout.sheet, f"{column_letter(c)}{r}") for r in rows for c in cols]
    return TableResolution(cells=cells)
