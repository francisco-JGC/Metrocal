"""Extraccion directa del libro XLSX original.

Completa lo que el inventario OOXML previo no contenia: valores de las celdas
sin formula, formatos numericos, filas y columnas ocultas, celdas combinadas,
proteccion, y la **hoja a la que pertenece cada tabla**.

Reglas de manejo:

- El archivo se abre **solo para lectura** y nunca se recalcula ni se guarda.
- Los valores en cache se registran como evidencia, **jamas como prueba de
  exactitud**: proceden del ultimo recalculo de quien guardo el libro.
- Los datos personales de la hoja de clientes se **excluyen por omision**.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

from openpyxl import load_workbook
from openpyxl.utils import get_column_letter

#: Hojas cuyos valores no se extraen: contienen datos personales de clientes.
#: `LEEME.md` de Metrocal: "No adjuntar bases de clientes".
PRIVATE_SHEETS = frozenset({"BD Clientes"})

#: Formato numerico que Excel asigna cuando no hay formato explicito.
GENERAL_FORMAT = "General"


@dataclass(frozen=True, slots=True)
class CellValue:
    """Valor literal de una celda sin formula."""

    sheet: str
    cell: str
    value: Any
    data_type: str
    number_format: str

    def to_dict(self) -> dict[str, Any]:
        """Representacion serializable."""
        return {
            "sheet": self.sheet,
            "cell": self.cell,
            "reference": f"{self.sheet}!{self.cell}",
            "value": self.value,
            "data_type": self.data_type,
            "number_format": self.number_format,
        }


@dataclass(frozen=True, slots=True)
class TableLocation:
    """Tabla con la hoja a la que pertenece, leida del propio libro."""

    name: str
    sheet: str
    ref: str
    columns: tuple[str, ...]
    header_row_count: int
    totals_row_count: int

    def to_dict(self) -> dict[str, Any]:
        """Representacion serializable."""
        return {
            "name": self.name,
            "sheet": self.sheet,
            "ref": self.ref,
            "columns": list(self.columns),
            "header_row_count": self.header_row_count,
            "totals_row_count": self.totals_row_count,
            "source": "leido del XLSX original",
        }


@dataclass
class SheetLayout:
    """Disposicion de una hoja: lo que el inventario previo no traia."""

    name: str
    state: str
    hidden_rows: list[int] = field(default_factory=list)
    hidden_columns: list[str] = field(default_factory=list)
    merged_ranges: list[str] = field(default_factory=list)
    protected: bool = False
    max_row: int = 0
    max_column: int = 0
    comments: list[dict[str, str]] = field(default_factory=list)

    def to_dict(self) -> dict[str, Any]:
        """Representacion serializable."""
        return {
            "name": self.name,
            "state": self.state,
            "hidden_rows": self.hidden_rows,
            "hidden_columns": self.hidden_columns,
            "merged_ranges": self.merged_ranges,
            "protected": self.protected,
            "max_row": self.max_row,
            "max_column": self.max_column,
            "comments": self.comments,
        }


@dataclass
class WorkbookExtraction:
    """Resultado de leer el libro original."""

    source: str
    sha256: str
    values: list[CellValue] = field(default_factory=list)
    cached_results: list[CellValue] = field(default_factory=list)
    tables: list[TableLocation] = field(default_factory=list)
    layouts: list[SheetLayout] = field(default_factory=list)
    excluded_sheets: list[str] = field(default_factory=list)

    @property
    def counts(self) -> dict[str, int]:
        """Resumen numerico de lo extraido."""
        return {
            "literal_values": len(self.values),
            "cached_results": len(self.cached_results),
            "tables": len(self.tables),
            "sheets": len(self.layouts),
            "excluded_sheets": len(self.excluded_sheets),
        }


def _describe(value: Any) -> str:
    """Nombre del tipo de dato, para el inventario."""
    if value is None:
        return "vacio"
    if isinstance(value, bool):
        return "booleano"
    if isinstance(value, (int, float)):
        return "numero"
    if isinstance(value, str):
        return "error" if value.startswith("#") else "texto"
    return type(value).__name__


def extract(path: Path, sha256: str, *, include_private: bool = False) -> WorkbookExtraction:
    """Lee el libro original sin modificarlo ni recalcularlo.

    Args:
        path: ruta del XLSX.
        sha256: huella del archivo, para la procedencia.
        include_private: si se incluyen los valores de las hojas con datos
            personales. Por omision **no**.

    Raises:
        FileNotFoundError: si el libro no existe.
    """
    if not path.is_file():
        raise FileNotFoundError(f"no existe el libro: {path}")

    extraction = WorkbookExtraction(source=path.name, sha256=sha256)

    # `data_only=False` conserva las formulas; se abre una segunda vez con
    # `data_only=True` para leer los valores en cache por separado.
    book = load_workbook(filename=path, data_only=False, read_only=False)
    try:
        for worksheet in book.worksheets:
            layout = SheetLayout(
                name=worksheet.title,
                state=worksheet.sheet_state,
                merged_ranges=[str(r) for r in worksheet.merged_cells.ranges],
                protected=bool(worksheet.protection.sheet),
                max_row=worksheet.max_row or 0,
                max_column=worksheet.max_column or 0,
            )
            for index, dimension in worksheet.row_dimensions.items():
                if dimension.hidden:
                    layout.hidden_rows.append(int(index))
            for key, dimension in worksheet.column_dimensions.items():
                if dimension.hidden:
                    layout.hidden_columns.append(str(key))
            for coordinate, comment in _iter_comments(worksheet):
                layout.comments.append({"cell": coordinate, "text": comment})
            extraction.layouts.append(layout)

            # La hoja declara sus propias tablas: resuelve sin inferencia la
            # pertenencia que el inventario OOXML no registraba.
            for table in worksheet.tables.values():
                extraction.tables.append(
                    TableLocation(
                        name=table.displayName or table.name,
                        sheet=worksheet.title,
                        ref=table.ref,
                        columns=tuple(c.name for c in table.tableColumns),
                        header_row_count=table.headerRowCount or 0,
                        totals_row_count=table.totalsRowCount or 0,
                    )
                )

            if worksheet.title in PRIVATE_SHEETS and not include_private:
                extraction.excluded_sheets.append(worksheet.title)
                continue

            for row in worksheet.iter_rows():
                for cell in row:
                    value = cell.value
                    if value is None:
                        continue
                    if isinstance(value, str) and value.startswith("="):
                        continue  # es una formula, ya esta inventariada
                    extraction.values.append(
                        CellValue(
                            sheet=worksheet.title,
                            cell=cell.coordinate,
                            value=value,
                            data_type=_describe(value),
                            number_format=cell.number_format or GENERAL_FORMAT,
                        )
                    )
    finally:
        book.close()

    cached = load_workbook(filename=path, data_only=True, read_only=True)
    try:
        for worksheet in cached.worksheets:
            if worksheet.title in PRIVATE_SHEETS and not include_private:
                continue
            for row in worksheet.iter_rows():
                for cell in row:
                    if cell.value is None:
                        continue
                    extraction.cached_results.append(
                        CellValue(
                            sheet=worksheet.title,
                            cell=cell.coordinate,
                            value=cell.value,
                            data_type=_describe(cell.value),
                            number_format=GENERAL_FORMAT,
                        )
                    )
    finally:
        cached.close()

    return extraction


def _iter_comments(worksheet: Any) -> list[tuple[str, str]]:
    """Comentarios de la hoja, si los hay."""
    found: list[tuple[str, str]] = []
    for row in worksheet.iter_rows():
        for cell in row:
            comment = getattr(cell, "comment", None)
            if comment is not None and comment.text:
                found.append((cell.coordinate, comment.text.strip()))
    return found


def column_letters(count: int) -> list[str]:
    """Letras de columna de 1 a `count`. Utilidad para informes."""
    return [get_column_letter(i) for i in range(1, count + 1)]
