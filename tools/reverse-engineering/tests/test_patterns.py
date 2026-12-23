"""Normalizacion de algoritmos repetidos."""

from __future__ import annotations

from metrocal_re.analysis.patterns import coverage, group_algorithms


def test_same_algorithm_on_different_rows_forms_one_group() -> None:
    formulas = [
        ("Hoja", f"D{row}", f'IFERROR(VLOOKUP(C{row},BD!$A$1:$D$9,4,FALSE),"")')
        for row in range(2, 12)
    ]
    groups = group_algorithms(formulas)

    assert len(groups) == 1
    assert groups[0].size == 10
    assert groups[0].functions == {"IFERROR", "VLOOKUP"}


def test_different_constants_are_different_algorithms() -> None:
    groups = group_algorithms([("H", "A1", "B1*453.592"), ("H", "A2", "B2*0.453592")])
    assert len(groups) == 2


def test_groups_are_ordered_by_size_and_identified() -> None:
    formulas = [("H", f"A{i}", "B1+1") for i in range(5)] + [("H", "Z1", "C1*2")]
    groups = group_algorithms(formulas)

    assert [g.identifier for g in groups] == ["ALG-0001", "ALG-0002"]
    assert groups[0].size == 5


def test_coverage_reports_how_many_algorithms_cover_most_cells() -> None:
    formulas = [("H", f"A{i}", "B1+1") for i in range(90)]
    formulas += [("H", f"Z{i}", f"C{i}*2") for i in range(10)]
    summary = coverage(group_algorithms(formulas))

    assert summary["formulas_agrupadas"] == 100
    assert summary["algoritmos_para_cubrir_80_por_ciento"] == 1


def test_unparsable_formulas_are_skipped_not_invented() -> None:
    groups = group_algorithms([("H", "A1", "IF(A1"), ("H", "A2", "B2+1")])
    assert len(groups) == 1
    assert groups[0].instances[0]["cell"] == "A2"
