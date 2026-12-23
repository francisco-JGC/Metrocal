"""Grafo de dependencias y resolucion de referencias estructuradas."""

from __future__ import annotations

from pathlib import Path

from metrocal_re.analysis.dependencies import DependencyGraph, build_graph, node_id
from metrocal_re.analysis.expansion import expand_workbook
from metrocal_re.ooxml.workbook import load_inventory


def _graph(path: Path) -> DependencyGraph:
    inventory = load_inventory(path)
    report = expand_workbook(inventory)
    expanded = {(f.sheet, f.cell): f.expanded for f in report.formulas}
    return build_graph(inventory, expanded)


def test_direct_dependencies_become_edges(synthetic_inventory: Path) -> None:
    graph = _graph(synthetic_inventory).graph
    assert graph.has_edge(node_id("Datos", "B2"), node_id("Datos", "D2"))
    assert graph.has_edge(node_id("Datos", "D2"), node_id("Datos", "E2"))


def test_this_row_resolves_to_a_single_cell_not_the_whole_table(
    synthetic_inventory: Path,
) -> None:
    # Resolver `[#This Row]` como la tabla entera creaba ciclos inexistentes.
    graph = _graph(synthetic_inventory).graph
    target = node_id("Patrones", "C2")
    sources = list(graph.predecessors(target))
    assert sources == [node_id("Patrones", "B2")]
    assert target not in sources


def test_the_graph_has_no_cycles_and_can_be_ordered(synthetic_inventory: Path) -> None:
    dependencies = _graph(synthetic_inventory)
    assert dependencies.cycles() == []
    order = dependencies.topological_order()
    assert order is not None
    assert order.index(node_id("Datos", "D2")) < order.index(node_id("Datos", "E2"))


def test_inputs_and_terminals_are_identified(synthetic_inventory: Path) -> None:
    dependencies = _graph(synthetic_inventory)
    assert node_id("Datos", "B2") in dependencies.input_nodes
    assert node_id("Datos", "E2") in dependencies.terminal_nodes
