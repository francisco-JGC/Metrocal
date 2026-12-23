"""Expansion de formulas compartidas sobre un libro sintetico."""

from __future__ import annotations

from pathlib import Path

from metrocal_re.analysis.expansion import expand_workbook
from metrocal_re.ooxml.workbook import load_inventory


def test_every_declared_formula_is_reconstructed(synthetic_inventory: Path) -> None:
    inventory = load_inventory(synthetic_inventory)
    report = expand_workbook(inventory)

    assert report.counts["total"] == inventory.summary["total"]
    assert report.orphans == []
    assert report.ambiguous_groups == []


def test_followers_inherit_the_anchor_shifted(synthetic_inventory: Path) -> None:
    report = expand_workbook(load_inventory(synthetic_inventory))
    by_cell = {(f.sheet, f.cell): f for f in report.formulas}

    assert by_cell[("Datos", "D2")].expanded == "B2-C2"
    assert by_cell[("Datos", "D3")].expanded == "B3-C3"
    assert by_cell[("Datos", "D4")].expanded == "B4-C4"


def test_reconstructed_cells_are_marked_as_such(synthetic_inventory: Path) -> None:
    report = expand_workbook(load_inventory(synthetic_inventory))
    follower = next(f for f in report.formulas if f.cell == "D3")

    assert follower.literal is None
    assert follower.note is not None
    assert follower.anchor == "D2"
