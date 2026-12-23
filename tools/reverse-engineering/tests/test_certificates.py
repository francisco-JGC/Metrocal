"""Analisis de las variantes de certificado."""

from __future__ import annotations

from metrocal_re.analysis.certificates import (
    analyze_field,
    analyze_profiles,
    comparison_matrix,
)


def test_fixed_is_detected_as_text_formatting() -> None:
    field = analyze_field("+ONA_kg", "B31", "FIXED(T21,decim+2)")
    assert field.produces_text
    assert field.formatting == ["FIXED"]
    assert field.decimals == "(decim + 2)"


def test_conversion_constants_are_recorded_not_unified() -> None:
    field = analyze_field("+ONA_kg&lb", "D31", "T21*453.592")
    assert field.constants == ["453.592"]

    other = analyze_field("+ONA_kg&lb", "D32", "T21*0.453592")
    assert other.constants == ["0.453592"]


def test_convert_function_is_flagged() -> None:
    field = analyze_field("+ONA_kg&lb", "E31", 'CONVERT(T21,"kg","lbm")')
    assert field.conversions == ["CONVERT"]


def test_second_table_requires_a_qualified_reference_to_the_engine_sheet() -> None:
    # Una referencia a la fila 40 de la propia hoja de certificado no prueba
    # que exista una segunda tabla de resultados.
    same_sheet = analyze_profiles([("+ONA_kg", "B40", "FIXED(T40,2)")])
    assert not same_sheet["+ONA_kg"].uses_second_table

    qualified = analyze_profiles([("+ONA_lb&kg", "B40", "FIXED('kU(E)'!T36,2)")])
    assert qualified["+ONA_lb&kg"].uses_second_table
    assert qualified["+ONA_lb&kg"].second_table_mechanism.startswith("valores calculados")


def test_conversion_in_the_sheet_is_a_different_mechanism() -> None:
    converted = analyze_profiles([("+ONA_kg&lb", "B40", 'CONVERT(\'kU(E)\'!T21,"kg","lbm")')])
    summary = converted["+ONA_kg&lb"]
    assert summary.uses_second_table
    assert "conversion en la hoja" in summary.second_table_mechanism


def test_comparison_matrix_marks_cells_that_differ() -> None:
    summaries = analyze_profiles(
        [
            ("+ONA_kg", "B31", "FIXED(T21,2)"),
            ("-ONA_kg", "B31", "FIXED(T21,0)"),
            ("+ONA_lb&kg", "B31", "FIXED(T21,2)"),
        ]
    )
    rows = comparison_matrix(summaries)
    row = next(r for r in rows if r["cell"] == "B31")

    assert row["identical_across_profiles"] is False
    assert row["-ONA_lb&kg"] is None
