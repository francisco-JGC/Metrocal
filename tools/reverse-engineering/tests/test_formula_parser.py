"""El AST debe reflejar la semantica real de Excel, no la intuicion."""

from __future__ import annotations

from metrocal_re.formula.ast import Binary, FunctionCall, Node, Unary
from metrocal_re.formula.parser import parse
from metrocal_re.formula.render import render, skeleton


def root_of(formula: str) -> Node:
    """Devuelve la raiz del AST, fallando si la formula no se analiza."""
    parsed = parse(formula)
    assert parsed.root is not None, parsed.error
    return parsed.root


def test_power_is_left_associative_in_excel() -> None:
    # Excel evalua 2^3^2 como (2^3)^2 = 64, no como 2^(3^2) = 512.
    root = parse("2^3^2").root
    assert isinstance(root, Binary)
    assert isinstance(root.left, Binary)
    assert render(root) == "((2 ^ 3) ^ 2)"


def test_unary_minus_binds_tighter_than_power() -> None:
    # En Excel -2^2 vale 4: el signo se aplica antes que la potencia.
    root = parse("-2^2").root
    assert isinstance(root, Binary)
    assert isinstance(root.left, Unary)


def test_comparison_binds_looser_than_arithmetic() -> None:
    assert render(root_of("A1+1>=B1*2")) == "((A1 + 1) >= (B1 * 2))"


def test_versioned_function_name_is_normalized() -> None:
    parsed = parse("_xlfn.STDEV.S(A1:A5)")
    call = parsed.root
    assert isinstance(call, FunctionCall)
    assert call.name == "STDEV.S"
    assert call.raw_name == "_xlfn.STDEV.S"
    assert parsed.functions == {"STDEV.S"}


def test_omitted_arguments_are_preserved() -> None:
    call = parse('IF(A1,,"no")').root
    assert isinstance(call, FunctionCall)
    assert call.arguments[1] is None


def test_collects_names_references_and_tables() -> None:
    parsed = parse('IF(UnidadEscala="kg",tblBD_PatronMasa[[#This Row],[mpe]],Calibración!$C$15)')
    assert parsed.names == {"UnidadEscala"}
    assert parsed.structured == {"tblBD_PatronMasa"}
    assert [r.raw for r in parsed.references] == ["Calibración!$C$15"]


def test_a_failure_never_invents_a_formula() -> None:
    parsed = parse("IF(A1")
    assert not parsed.resolved
    assert parsed.root is None
    # El texto original se conserva intacto para poder inventariarlo.
    assert parsed.source == "IF(A1"
    assert parsed.error


def test_skeleton_groups_the_same_algorithm_on_different_cells() -> None:
    a = skeleton(root_of('IFERROR(VLOOKUP(C5,BD!A1:D9,4,FALSE),"")'))
    b = skeleton(root_of('IFERROR(VLOOKUP(C6,BD!A1:D9,4,FALSE),"")'))
    assert a == b


def test_skeleton_keeps_literals_apart() -> None:
    # 453.592 y 0.453592 son algoritmos distintos, no el mismo con otro dato.
    a = skeleton(root_of("A1*453.592"))
    b = skeleton(root_of("A1*0.453592"))
    assert a != b
