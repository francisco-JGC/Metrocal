"""Extraccion de referencias de hoja de calculo."""

from __future__ import annotations

from metrocal_re.references import extract_references, looks_like_cell_reference


def normalizadas(formula: str) -> list[str]:
    return [ref.normalized() for ref in extract_references(formula)]


def test_extrae_celdas_simples() -> None:
    assert normalizadas("=A1+B2") == ["A1", "B2"]


def test_ignora_los_marcadores_absolutos() -> None:
    assert normalizadas("=$A$1*$B2") == ["A1", "B2"]


def test_extrae_rangos_y_hojas() -> None:
    assert normalizadas("=PROMEDIO(Mediciones!C4:C9)") == ["Mediciones!C4:C9"]


def test_admite_hojas_con_espacios() -> None:
    assert normalizadas("='Hoja de datos'!B7") == ["Hoja de datos!B7"]


def test_no_confunde_literales_de_texto_con_celdas() -> None:
    # "A1" dentro de comillas es texto, no una referencia.
    assert normalizadas('=SI(C3="A1";D4;E5)') == ["C3", "D4", "E5"]


def test_no_repite_referencias() -> None:
    assert normalizadas("=A1+A1+$A$1") == ["A1"]


def test_reconoce_identificadores_con_forma_de_celda() -> None:
    assert looks_like_cell_reference("B23")
    assert looks_like_cell_reference("ZZZ9999")
    assert not looks_like_cell_reference("masa_neta")
    assert not looks_like_cell_reference("lectura1_patron")
