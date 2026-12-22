"""Extraccion de referencias de hoja de calculo."""

from __future__ import annotations

from metrocal_re.references import extract_references, looks_like_cell_reference


def normalized(formula: str) -> list[str]:
    return [ref.normalized() for ref in extract_references(formula)]


def test_extracts_plain_cells() -> None:
    assert normalized("=A1+B2") == ["A1", "B2"]


def test_ignores_absolute_markers() -> None:
    assert normalized("=$A$1*$B2") == ["A1", "B2"]


def test_extracts_ranges_and_sheets() -> None:
    assert normalized("=PROMEDIO(Mediciones!C4:C9)") == ["Mediciones!C4:C9"]


def test_supports_sheet_names_with_spaces() -> None:
    assert normalized("='Hoja de datos'!B7") == ["Hoja de datos!B7"]


def test_does_not_mistake_text_literals_for_cells() -> None:
    # "A1" dentro de comillas es texto, no una referencia.
    assert normalized('=SI(C3="A1";D4;E5)') == ["C3", "D4", "E5"]


def test_does_not_repeat_references() -> None:
    assert normalized("=A1+A1+$A$1") == ["A1"]


def test_recognizes_cell_shaped_identifiers() -> None:
    assert looks_like_cell_reference("B23")
    assert looks_like_cell_reference("ZZZ9999")
    assert not looks_like_cell_reference("masa_neta")
    assert not looks_like_cell_reference("lectura1_patron")
