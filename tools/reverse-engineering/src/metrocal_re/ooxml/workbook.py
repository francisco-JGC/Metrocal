"""Modelo tipado del inventario OOXML.

El inventario es la unica fuente disponible mientras no se autorice el acceso
al XLSX original. Este modulo lo carga en estructuras tipadas y **no** lo
interpreta: toda inferencia semantica ocurre mas adelante y queda marcada
como tal.
"""

from __future__ import annotations

import json
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any


@dataclass(frozen=True, slots=True)
class FormulaCell:
    """Una celda con formula, tal como la registro la extraccion."""

    sheet: str
    cell: str
    kind: str
    literal: str | None
    anchor: str | None
    row_offset: int
    column_offset: int
    shared_index: str | None
    array_ref: str | None

    @property
    def has_text(self) -> bool:
        """Indica si la celda trae el texto de la formula."""
        return bool((self.literal or "").strip())


@dataclass(frozen=True, slots=True)
class DefinedName:
    """Nombre definido del libro."""

    name: str
    definition: str
    scope: str | None = None


@dataclass(frozen=True, slots=True)
class Table:
    """Tabla estructurada de Excel."""

    name: str
    display_name: str
    ref: str
    sheet: str | None
    columns: tuple[str, ...]


@dataclass(frozen=True, slots=True)
class Sheet:
    """Hoja del libro."""

    name: str
    state: str
    formulas: tuple[FormulaCell, ...]
    validations: tuple[dict[str, Any], ...]
    conditional_formats: tuple[dict[str, Any], ...]
    cached_errors: tuple[dict[str, Any], ...]
    merged_ranges: tuple[Any, ...]
    hidden_rows: tuple[Any, ...]
    hidden_column_intervals: tuple[Any, ...]


@dataclass
class WorkbookInventory:
    """Inventario completo del libro."""

    source: str
    sha256: str
    classification: str
    notes: tuple[str, ...]
    sheets: tuple[Sheet, ...]
    defined_names: tuple[DefinedName, ...]
    tables: tuple[Table, ...]
    summary: dict[str, Any] = field(default_factory=dict)

    @property
    def formulas(self) -> list[FormulaCell]:
        """Todas las celdas con formula, en el orden de la extraccion."""
        return [f for sheet in self.sheets for f in sheet.formulas]

    def sheet(self, name: str) -> Sheet | None:
        """Busca una hoja por nombre."""
        return next((s for s in self.sheets if s.name == name), None)


def _table_sheet(ref_owner: dict[str, Any]) -> str | None:
    """La extraccion no siempre registra la hoja de la tabla."""
    return ref_owner.get("sheet")


def load_inventory(path: Path) -> WorkbookInventory:
    """Carga el inventario OOXML desde su archivo JSON.

    Raises:
        FileNotFoundError: si el inventario no existe.
        ValueError: si el archivo no tiene la estructura esperada.
    """
    if not path.is_file():
        raise FileNotFoundError(f"no existe el inventario: {path}")

    raw = json.loads(path.read_text(encoding="utf-8"))
    for required in ("sheets", "defined_names", "summary", "sha256"):
        if required not in raw:
            raise ValueError(f"el inventario no contiene `{required}`")

    sheets: list[Sheet] = []
    for s in raw["sheets"]:
        formulas = tuple(
            FormulaCell(
                sheet=s["name"],
                cell=f["cell"],
                kind=f.get("type", "normal"),
                literal=f.get("formula"),
                anchor=f.get("anchor"),
                row_offset=int(f.get("row_offset") or 0),
                column_offset=int(f.get("column_offset") or 0),
                shared_index=(f.get("attributes") or {}).get("si"),
                array_ref=(f.get("attributes") or {}).get("ref")
                if f.get("type") == "array"
                else None,
            )
            for f in s.get("formulas", [])
        )
        sheets.append(
            Sheet(
                name=s["name"],
                state=s.get("state", "visible"),
                formulas=formulas,
                validations=tuple(s.get("validations", [])),
                conditional_formats=tuple(s.get("conditional_formats", [])),
                cached_errors=tuple(s.get("cached_errors", [])),
                merged_ranges=tuple(s.get("merged_ranges", [])),
                hidden_rows=tuple(s.get("hidden_rows", [])),
                hidden_column_intervals=tuple(s.get("hidden_column_intervals", [])),
            )
        )

    names = tuple(
        DefinedName(
            name=(n.get("attributes") or {}).get("name", ""),
            definition=n.get("definition", ""),
            scope=(n.get("attributes") or {}).get("localSheetId"),
        )
        for n in raw.get("defined_names", [])
    )

    tables = tuple(
        Table(
            name=(t.get("attributes") or {}).get("name", ""),
            display_name=(t.get("attributes") or {}).get("displayName", ""),
            ref=(t.get("attributes") or {}).get("ref", ""),
            sheet=_table_sheet(t),
            columns=tuple(
                (c.get("attributes") or {}).get("name", "") for c in t.get("columns", [])
            ),
        )
        for t in raw.get("tables", [])
    )

    return WorkbookInventory(
        source=raw.get("source", ""),
        sha256=raw["sha256"],
        classification=raw.get("classification", ""),
        notes=tuple(raw.get("notes", [])),
        sheets=tuple(sheets),
        defined_names=names,
        tables=tables,
        summary=raw.get("summary", {}),
    )
