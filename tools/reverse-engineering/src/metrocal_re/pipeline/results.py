"""Lectura de los resultados de calibracion desde el libro ya recalculado.

Lee exactamente las celdas que el servicio de produccion de Metrocal publica
en el certificado. **No formatea ni redondea**: devuelve los valores crudos.
El formato de presentacion es una decision posterior y auditada.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

from openpyxl import load_workbook

from metrocal_re.pipeline import cellmap


@dataclass
class ResultRow:
    """Una fila de la tabla de resultados del certificado."""

    row: int
    reference_mass: Any = None
    equipment_indication: Any = None
    error: Any = None
    expanded_uncertainty: Any = None
    repeatability: Any = None
    maximum_eccentricity: Any = None

    def to_dict(self) -> dict[str, Any]:
        """Representacion serializable."""
        return {
            "row": self.row,
            "reference_mass": self.reference_mass,
            "equipment_indication": self.equipment_indication,
            "error": self.error,
            "expanded_uncertainty": self.expanded_uncertainty,
            "repeatability": self.repeatability,
            "maximum_eccentricity": self.maximum_eccentricity,
        }


@dataclass
class CalibrationResults:
    """Resultados completos leidos del libro."""

    workbook: str
    unit: str
    result_sheet: str
    rows: list[ResultRow] = field(default_factory=list)
    second_table: list[ResultRow] = field(default_factory=list)
    environment: dict[str, dict[str, Any]] = field(default_factory=dict)
    cmc: list[dict[str, Any]] = field(default_factory=list)
    errors_found: list[str] = field(default_factory=list)

    @property
    def has_errors(self) -> bool:
        """Indica si alguna celda publicada contiene un valor de error."""
        return bool(self.errors_found)

    def to_dict(self) -> dict[str, Any]:
        """Representacion serializable."""
        return {
            "workbook": self.workbook,
            "unit": self.unit,
            "result_sheet": self.result_sheet,
            "rows": [r.to_dict() for r in self.rows],
            "second_table": [r.to_dict() for r in self.second_table],
            "environment": self.environment,
            "cmc": self.cmc,
            "errors_found": self.errors_found,
            "has_errors": self.has_errors,
        }


def _is_error(value: Any) -> bool:
    """Indica si el valor es un codigo de error de Excel."""
    return isinstance(value, str) and value.startswith("#")


def _read_table(sheet: Any, first_row: int, count: int, errors: list[str]) -> list[ResultRow]:
    """Lee `count` filas de la tabla de resultados a partir de `first_row`."""
    columns = cellmap.RESULT_COLUMNS
    rows: list[ResultRow] = []
    for offset in range(count):
        row_number = first_row + offset
        entry = ResultRow(row=row_number)
        entry.reference_mass = sheet[f"{columns.reference_mass}{row_number}"].value
        entry.equipment_indication = sheet[f"{columns.equipment_indication}{row_number}"].value
        entry.error = sheet[f"{columns.error}{row_number}"].value
        entry.expanded_uncertainty = sheet[f"{columns.expanded_uncertainty}{row_number}"].value
        # Solo las dos primeras filas publican estos dos campos.
        if offset < cellmap.ROWS_WITH_REPEATABILITY:
            entry.repeatability = sheet[f"{columns.repeatability}{row_number}"].value
            entry.maximum_eccentricity = sheet[f"{columns.maximum_eccentricity}{row_number}"].value
        for name, value in entry.to_dict().items():
            if _is_error(value):
                errors.append(f"{sheet.title}!fila {row_number} campo {name}: {value}")
        rows.append(entry)
    return rows


def read(
    workbook_path: Path,
    unit: str,
    point_count: int,
    *,
    additional_table_unit: str = "",
) -> CalibrationResults:
    """Lee los resultados del libro recalculado.

    Args:
        workbook_path: libro ya recalculado.
        unit: unidad del instrumento; determina la hoja de resultados.
        point_count: numero de puntos de linealidad del caso.
        additional_table_unit: unidad de la segunda tabla, si se publica.

    Raises:
        FileNotFoundError: si el libro no existe.
        KeyError: si la unidad no esta soportada.
    """
    if not workbook_path.is_file():
        raise FileNotFoundError(f"no existe el libro: {workbook_path}")

    sheet_name = cellmap.result_sheet_for(unit)
    book = load_workbook(workbook_path, data_only=True)
    try:
        results = CalibrationResults(
            workbook=workbook_path.name, unit=unit, result_sheet=sheet_name
        )
        sheet = book[sheet_name]

        # El servicio de produccion recorre `puntos + 2` filas: los puntos mas
        # la fila de cero y una de cierre.
        results.rows = _read_table(
            sheet, cellmap.RESULT_FIRST_ROW, point_count + 2, results.errors_found
        )

        if additional_table_unit:
            extra_sheet = book[cellmap.result_sheet_for(additional_table_unit)]
            results.second_table = _read_table(
                extra_sheet,
                cellmap.RESULT_SECOND_TABLE_FIRST_ROW,
                point_count + 2,
                results.errors_found,
            )

        for magnitude, (value_cell, tolerance_cell) in cellmap.ENVIRONMENT_CELLS.items():
            results.environment[magnitude] = {
                "value": sheet[value_cell].value,
                "tolerance": sheet[tolerance_cell].value,
            }

        cmc_sheet = book[cellmap.CMC_SHEET]
        for offset in range(cellmap.CMC_ROWS):
            row_number = cellmap.CMC_FIRST_ROW + offset
            results.cmc.append(
                {
                    name: cmc_sheet[f"{column}{row_number}"].value
                    for name, column in cellmap.CMC_COLUMNS.items()
                }
                | {"row": row_number}
            )

        return results
    finally:
        book.close()
