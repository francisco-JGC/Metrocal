"""Resolucion de referencias estructuradas e inferencia de la hoja."""

from __future__ import annotations

from pathlib import Path

from metrocal_re.analysis.dependencies import node_id
from metrocal_re.analysis.tables import (
    TableLayout,
    infer_table_sheets,
    resolve_structured,
)
from metrocal_re.ooxml.workbook import load_inventory


def _layout(path: Path) -> TableLayout:
    layouts = infer_table_sheets(load_inventory(path))
    return layouts["tblPatron"]


def test_sheet_is_inferred_from_this_row_usage(synthetic_inventory: Path) -> None:
    layout = _layout(synthetic_inventory)
    assert layout.sheet == "Patrones"
    assert "#This Row" in layout.sheet_evidence


def test_this_row_designates_exactly_one_cell(synthetic_inventory: Path) -> None:
    layout = _layout(synthetic_inventory)
    resolution = resolve_structured(
        "tblPatron[[#This Row],[Masa]]", layout, current_row=2, node_id=node_id
    )
    assert resolution.cells == [node_id("Patrones", "B2")]


def test_a_whole_column_spans_the_data_rows(synthetic_inventory: Path) -> None:
    layout = _layout(synthetic_inventory)
    resolution = resolve_structured("tblPatron[Masa]", layout, 2, node_id)
    assert resolution.cells == [
        node_id("Patrones", "B2"),
        node_id("Patrones", "B3"),
        node_id("Patrones", "B4"),
    ]


def test_a_column_span_covers_the_block(synthetic_inventory: Path) -> None:
    layout = _layout(synthetic_inventory)
    resolution = resolve_structured("tblPatron[[Codigo]:[Masa]]", layout, 2, node_id)
    assert len(resolution.cells) == 6


def test_an_unknown_column_is_reported_not_guessed(synthetic_inventory: Path) -> None:
    layout = _layout(synthetic_inventory)
    resolution = resolve_structured("tblPatron[Inexistente]", layout, 2, node_id)
    assert resolution.cells == []
    assert resolution.reason is not None
    assert "Inexistente" in resolution.reason


def test_this_row_outside_the_table_is_reported(synthetic_inventory: Path) -> None:
    layout = _layout(synthetic_inventory)
    resolution = resolve_structured(
        "tblPatron[[#This Row],[Masa]]", layout, current_row=999, node_id=node_id
    )
    assert resolution.cells == []
    assert "fuera del rango" in (resolution.reason or "")
