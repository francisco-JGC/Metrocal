"""Pruebas del traductor de formulas de Excel al DSL del motor."""

from __future__ import annotations

from metrocal_re.pipeline.translate_dsl import (
    RowContext,
    TranslationContext,
    translate_with_context,
)


def _ctx(
    known: set[str] | None = None,
    row: RowContext | None = None,
    range_bindings: dict[tuple[str, str], str] | None = None,
) -> TranslationContext:
    """Contexto minimo de traduccion para las pruebas."""
    return TranslationContext(
        sheet="Calibración",
        known=known or set(),
        row=row,
        range_bindings=range_bindings or {},
    )


def test_excel_comparison_operators_map_to_dsl() -> None:
    ctx = _ctx(known={"c_calibracion_a1", "c_calibracion_b1"})
    result = translate_with_context("IF(A1<>0,A1=B1,A1>=B1)", ctx)
    assert result.translated
    expression = result.expression or ""
    assert "<>" not in expression
    assert "(c_calibracion_a1 != 0)" in expression
    assert "(c_calibracion_a1 == c_calibracion_b1)" in expression
    assert "(c_calibracion_a1 >= c_calibracion_b1)" in expression


def test_row_context_resolves_same_row_references_to_bare_columns() -> None:
    ctx = _ctx(
        row=RowContext(
            block="repetibilidad",
            current_row=40,
            first_row=40,
            last_row=44,
            columns_by_letter={"E": "indicacion", "F": "sin_carga"},
        )
    )
    result = translate_with_context('IF(E40="","",E40-F40)', ctx)
    assert result.translated
    assert result.expression == 'si((indicacion == ""), "", (indicacion - sin_carga))'


def test_absolute_reference_inside_block_becomes_elemento() -> None:
    ctx = _ctx(
        row=RowContext(
            block="excentricidad",
            current_row=52,
            first_row=51,
            last_row=55,
            columns_by_letter={"G": "diferencia"},
        )
    )
    result = translate_with_context('IFERROR(G52-$G$51,"")', ctx)
    assert result.translated
    assert "elemento(excentricidad__diferencia, 1)" in (result.expression or "")


def test_range_binding_maps_a_sheet_range_to_a_block_column() -> None:
    ctx = _ctx(range_bindings={("Calibración", "G40:G44"): "repetibilidad__diferencia"})
    result = translate_with_context(
        'IFERROR(STDEV.S(IF(G40:G44<>0,G40:G44))/SQRT(COUNTIF(G40:G44,"<>0")),"")',
        ctx,
    )
    assert result.translated
    assert (
        result.expression == "si_error((desv_est_muestral(excluir(repetibilidad__diferencia, 0))"
        ' / raiz(cuenta(excluir(repetibilidad__diferencia, 0)))), "")'
    )


def test_unknown_reference_blocks_instead_of_guessing() -> None:
    result = translate_with_context("ZZ99*2", _ctx())
    assert not result.translated
    assert result.blockers
