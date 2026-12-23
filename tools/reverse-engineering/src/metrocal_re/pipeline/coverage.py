"""Medicion de cobertura de traduccion sobre el libro completo.

Distingue los niveles que exige el encargo: una formula *analizada* no es una
*traducida*, ni una traducida es *ejecutable*, ni una ejecutable fue
*ejecutada*, ni una ejecutada esta *validada contra una referencia*.

Este modulo mide el nivel **traducida**: cuantas formulas tienen una
expresion del DSL equivalente, con el contexto completo disponible (esquemas
de tabla reales, tablas materializadas, contextos de fila y valores literales
del libro como constantes conocidas).
"""

from __future__ import annotations

import collections
import json
from dataclasses import dataclass, field
from pathlib import Path

from metrocal_re.formula.translate import CellReferenceError, column_letter, parse_cell
from metrocal_re.ooxml.xlsx import extract
from metrocal_re.pipeline.materialize import discover_named_ranges, discover_static_ranges
from metrocal_re.pipeline.translate_dsl import (
    RowContext,
    TableSchema,
    TranslationContext,
    sanitize_identifier,
    technical_id,
    translate_with_context,
)


@dataclass
class CoverageReport:
    """Resultado de la medicion."""

    total: int = 0
    translated: int = 0
    by_sheet: dict[str, tuple[int, int]] = field(default_factory=dict)
    blockers: collections.Counter[str] = field(default_factory=collections.Counter)

    def to_dict(self) -> dict[str, object]:
        """Representacion serializable."""
        return {
            "total": self.total,
            "translated": self.translated,
            "percentage": round(100 * self.translated / self.total, 1) if self.total else 0,
            "by_sheet": {
                sheet: {"translated": ok, "total": total, "percentage": round(100 * ok / total, 1)}
                for sheet, (ok, total) in sorted(self.by_sheet.items(), key=lambda kv: -kv[1][1])
            },
            "top_blockers": [
                {"reason": reason, "count": count}
                for reason, count in self.blockers.most_common(10)
            ],
        }


def _table_geometry(ref: str) -> tuple[int, int, int, int] | None:
    start, _, end = ref.partition(":")
    try:
        first = parse_cell(start)
        last = parse_cell(end or start)
    except CellReferenceError:
        return None
    return first.column, first.row, last.column, last.row


def measure(sources: Path) -> CoverageReport:
    """Mide la cobertura de traduccion del libro completo."""
    expanded = json.loads(
        (sources.parent.parent / "outputs/NI-MCIT-B-01/expanded-formulas.json").read_text()
    )
    inventory = json.loads((sources / "inventario_ooxml.json").read_text())
    workbook = extract(sources / "ni_mcit_b_01.xlsx", inventory["sha256"])

    formulas = expanded["formulas"]

    # --- contexto global -----------------------------------------------------
    known: set[str] = set()
    for item in formulas:
        known.add(technical_id(item["sheet"], item["cell"]))
    # Los valores literales del libro son materializables como constantes.
    for value in workbook.values:
        known.add(technical_id(value.sheet, value.cell))

    # Los 102 nombres definidos son variables con nombre propio.
    name_map = {
        (entry.get("attributes") or {}).get("name", ""): (entry.get("attributes") or {}).get(
            "name", ""
        )
        for entry in inventory.get("defined_names", [])
    }
    name_map.pop("", None)
    known |= set(name_map)

    schemas: dict[str, TableSchema] = {}
    materialized: dict[str, str] = {}
    geometry: dict[str, tuple[int, int, int, int]] = {}
    for table in workbook.tables:
        schemas[table.name] = TableSchema(
            name=table.name, sheet=table.sheet, columns=tuple(table.columns)
        )
        materialized[table.name] = sanitize_identifier(table.name)
        bounds = _table_geometry(table.ref)
        if bounds is not None:
            geometry[table.name] = bounds

    # Rangos estaticos de busqueda, materializables con sus valores reales.
    static_ranges = discover_static_ranges(formulas, workbook)
    range_tables = {key: materialized.engine_name for key, materialized in static_ranges.items()}
    named_ranges = discover_named_ranges(inventory.get("defined_names", []), workbook, formulas)
    name_tables = {name: materialized.engine_name for name, materialized in named_ranges.items()}

    report = CoverageReport()
    for item in formulas:
        sheet, cell = item["sheet"], item["cell"]
        report.total += 1
        ok, total = report.by_sheet.get(sheet, (0, 0))

        # Contexto de fila: la formula vive dentro del area de datos de una
        # tabla, de modo que se traduciria como columna de su bloque.
        row_context = None
        try:
            position = parse_cell(cell)
        except CellReferenceError:
            position = None
        if position is not None:
            for table_name, (col0, row0, col1, row1) in geometry.items():
                schema = schemas[table_name]
                if (
                    schema.sheet == sheet
                    and col0 <= position.column <= col1
                    and row0 < position.row <= row1
                ):
                    columns_by_letter = {
                        column_letter(col0 + offset): sanitize_identifier(name)
                        for offset, name in enumerate(schema.columns)
                    }
                    row_context = RowContext(
                        block=sanitize_identifier(table_name),
                        current_row=position.row,
                        first_row=row0 + 1,
                        last_row=row1,
                        columns_by_letter=columns_by_letter,
                        excel_table=table_name,
                        columns_by_name={
                            name.strip().lower(): sanitize_identifier(name)
                            for name in schema.columns
                        },
                    )
                    break

        ctx = TranslationContext(
            sheet=sheet,
            known=known,
            tables=schemas,
            materialized=materialized,
            name_map=name_map,
            range_tables=range_tables,
            name_tables=name_tables,
            row=row_context,
        )
        result = translate_with_context(item["expanded"], ctx)
        if result.translated:
            report.translated += 1
            report.by_sheet[sheet] = (ok + 1, total + 1)
        else:
            report.by_sheet[sheet] = (ok, total + 1)
            if result.blockers:
                report.blockers[result.blockers[0].split(":")[0][:56]] += 1

    return report
