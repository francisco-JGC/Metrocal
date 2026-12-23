"""Traslacion de referencias al expandir formulas compartidas."""

from __future__ import annotations

import pytest

from metrocal_re.formula.translate import (
    column_index,
    column_letter,
    shift_reference,
    translate,
)


@pytest.mark.parametrize(
    ("raw", "row_delta", "column_delta", "expected"),
    [
        ("A1", 1, 0, "A2"),
        ("A1", 0, 1, "B1"),
        ("$A$1", 5, 5, "$A$1"),
        ("$A1", 2, 3, "$A3"),
        ("A$1", 2, 3, "D$1"),
        ("B2:C3", 1, 1, "C3:D4"),
        ("Hoja!B2", 1, 1, "Hoja!C3"),
        ("'kU(E)'!$H$12:$H$19", 3, 2, "'kU(E)'!$H$12:$H$19"),
    ],
)
def test_shift_respects_absolute_markers(
    raw: str, row_delta: int, column_delta: int, expected: str
) -> None:
    assert shift_reference(raw, row_delta, column_delta) == expected


def test_shifting_outside_the_sheet_yields_ref_error() -> None:
    assert shift_reference("A1", -1, 0) == "#REF!"
    assert shift_reference("XFD1", 0, 1) == "#REF!"


def test_column_letters_round_trip() -> None:
    for index in (1, 26, 27, 702, 703, 16384):
        assert column_index(column_letter(index)) == index


def test_translate_only_moves_references() -> None:
    source = 'IFERROR(IF(UnidadEscala="lb",T21*453.592,""),"")'
    moved = translate(source, 0, 1)
    assert moved == 'IFERROR(IF(UnidadEscala="lb",U21*453.592,""),"")'
    # Ni el nombre definido ni el literal numerico se desplazan.
    assert "UnidadEscala" in moved
    assert "453.592" in moved


def test_translate_does_not_touch_references_inside_text() -> None:
    assert translate('IF(A1="B2","B2",A1)', 1, 0) == 'IF(A2="B2","B2",A2)'


def test_zero_offset_returns_the_formula_untouched() -> None:
    source = "SUM($A$1:$A$9)/COUNT(A1:A9)"
    assert translate(source, 0, 0) == source
