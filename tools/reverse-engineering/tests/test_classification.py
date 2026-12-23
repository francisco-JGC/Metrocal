"""Clasificacion semantica: conservadora y con evidencia."""

from __future__ import annotations

from metrocal_re.analysis.classification import (
    Category,
    CellClassification,
    Confidence,
    classify_cell,
    documented_zone,
)


def _classify(
    sheet: str,
    cell: str,
    *,
    has_formula: bool = False,
    formula: str | None = None,
    dependencies: int = 0,
    dependents: int = 0,
) -> CellClassification:
    return classify_cell(
        sheet,
        cell,
        has_formula=has_formula,
        formula=formula,
        dependencies=dependencies,
        dependents=dependents,
    )


def test_certificate_sheets_are_presentation() -> None:
    result = _classify("+ONA_kg", "B31", has_formula=True, formula="FIXED(T21,2)")
    assert result.category is Category.PRESENTATION
    assert result.confidence is Confidence.DOCUMENTED


def test_client_catalog_is_out_of_scope() -> None:
    result = _classify("BD Clientes", "B6")
    assert result.category is Category.OUT_OF_SCOPE
    assert "no exportar datos personales" in (result.note or "")


def test_documented_zones_are_recognized() -> None:
    zone = documented_zone("Calibración", "E42")
    assert zone is not None
    assert zone[0] is Category.MEASUREMENT


def test_a_formula_inside_a_capture_zone_is_derived_not_captured() -> None:
    # La zona indica el tema; que la celda tenga formula decide su papel.
    result = _classify("Calibración", "E42", has_formula=True, formula="A1+1", dependents=1)
    assert result.category is Category.INTERMEDIATE
    assert any("es derivada" in e for e in result.evidence)


def test_a_terminal_formula_is_a_result_candidate_only_inferred() -> None:
    result = _classify("Otra", "Z9", has_formula=True, formula="A1*2", dependents=0)
    assert result.category is Category.RESULT
    assert result.confidence is Confidence.INFERRED


def test_a_cell_without_formula_cannot_be_classified_without_values() -> None:
    result = _classify("Otra", "A1", dependents=3)
    assert result.category is Category.UNDETERMINED
    assert "sin el XLSX original" in (result.note or "")
