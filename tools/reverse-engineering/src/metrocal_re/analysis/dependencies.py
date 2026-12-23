"""Grafo de dependencias a nivel de celda.

Resuelve cada referencia de cada formula hasta las celdas concretas de las
que depende, incluyendo nombres definidos y referencias estructuradas de
tabla. Sobre el grafo resultante se calculan componentes fuertemente conexos
(ciclos), orden topologico, entradas, intermedias y resultados.

Lo que **no** hace: inferir semantica. Que una celda no tenga dependientes no
la convierte en un resultado publicado; eso se decide en la clasificacion, con
la evidencia del certificado.
"""

from __future__ import annotations

from dataclasses import dataclass, field

import networkx as nx

from metrocal_re.analysis.tables import TableLayout, infer_table_sheets, resolve_structured
from metrocal_re.formula.ast import Reference, StructuredReference
from metrocal_re.formula.parser import parse
from metrocal_re.formula.translate import CellReferenceError, column_letter, parse_cell
from metrocal_re.ooxml.workbook import WorkbookInventory

#: Numero maximo de celdas que se expanden de un rango. Por encima de este
#: limite el rango se registra como dependencia agregada, para que el grafo
#: siga siendo navegable. El limite queda documentado en los artefactos.
MAX_RANGE_CELLS = 2_000


def node_id(sheet: str, cell: str) -> str:
    """Identificador canonico de una celda dentro del libro."""
    return f"{sheet}!{cell.replace('$', '')}"


@dataclass
class ResolvedReference:
    """Referencia resuelta a celdas concretas."""

    raw: str
    sheet: str
    cells: list[str] = field(default_factory=list)
    truncated: bool = False
    unresolved_reason: str | None = None


def expand_range(sheet: str, start: str, end: str | None) -> tuple[list[str], bool]:
    """Devuelve las celdas de un rango y si hubo que truncarlo."""
    try:
        first = parse_cell(start)
    except CellReferenceError:
        return [], False
    if end is None:
        return [node_id(sheet, f"{column_letter(first.column)}{first.row}")], False
    try:
        last = parse_cell(end)
    except CellReferenceError:
        return [], False

    c0, c1 = sorted((first.column, last.column))
    r0, r1 = sorted((first.row, last.row))
    size = (c1 - c0 + 1) * (r1 - r0 + 1)
    if size > MAX_RANGE_CELLS:
        return [], True

    return [
        node_id(sheet, f"{column_letter(c)}{r}")
        for c in range(c0, c1 + 1)
        for r in range(r0, r1 + 1)
    ], False


class ReferenceResolver:
    """Traduce referencias textuales a celdas del libro."""

    def __init__(
        self,
        inventory: WorkbookInventory,
        authoritative_tables: dict[str, str] | None = None,
    ) -> None:
        self.inventory = inventory
        self.names = {n.name: n.definition for n in inventory.defined_names if n.name}
        self.tables = {t.display_name or t.name: t for t in inventory.tables}
        #: Geometria y hoja de cada tabla, inferidas con evidencia del libro.
        self.layouts: dict[str, TableLayout] = infer_table_sheets(inventory, authoritative_tables)
        self.sheet_names = {s.name for s in inventory.sheets}

    def resolve(self, reference: Reference, current_sheet: str) -> ResolvedReference:
        """Resuelve una referencia a la lista de celdas de las que depende."""
        sheet = reference.sheet or current_sheet
        if sheet not in self.sheet_names:
            return ResolvedReference(
                reference.raw,
                sheet,
                unresolved_reason=f"hoja desconocida: {sheet!r}",
            )
        cells, truncated = expand_range(sheet, reference.start, reference.end)
        if not cells and not truncated:
            return ResolvedReference(
                reference.raw, sheet, unresolved_reason="referencia no expandible"
            )
        return ResolvedReference(reference.raw, sheet, cells, truncated)

    def resolve_name(self, name: str, current_sheet: str) -> ResolvedReference | None:
        """Resuelve un nombre definido a las celdas que designa."""
        definition = self.names.get(name)
        if definition is None:
            return None
        parsed = parse(definition.lstrip("="))
        if not parsed.references:
            return ResolvedReference(
                name, current_sheet, unresolved_reason=f"nombre sin referencia: {definition!r}"
            )
        merged = ResolvedReference(name, current_sheet)
        for ref in parsed.references:
            inner = self.resolve(ref, current_sheet)
            merged.cells.extend(inner.cells)
            merged.truncated = merged.truncated or inner.truncated
            if inner.unresolved_reason:
                merged.unresolved_reason = inner.unresolved_reason
        return merged

    def resolve_table(
        self, node: StructuredReference, current_sheet: str, current_row: int
    ) -> ResolvedReference:
        """Resuelve una referencia estructurada a las celdas exactas.

        `[#This Row]` designa una sola celda; tratarla como la tabla completa
        genera dependencias falsas y ciclos inexistentes.
        """
        layout = self.layouts.get(node.table)
        if layout is None:
            return ResolvedReference(
                node.raw,
                current_sheet,
                unresolved_reason=f"tabla sin hoja determinada: {node.table!r}",
            )
        resolution = resolve_structured(node.raw, layout, current_row, node_id)
        if resolution.reason:
            return ResolvedReference(node.raw, layout.sheet, unresolved_reason=resolution.reason)
        return ResolvedReference(node.raw, layout.sheet, resolution.cells)


@dataclass
class DependencyGraph:
    """Grafo dirigido: una arista va de la dependencia a la celda dependiente."""

    graph: nx.DiGraph
    unresolved: list[dict[str, object]] = field(default_factory=list)
    truncated_ranges: list[dict[str, object]] = field(default_factory=list)

    @property
    def formula_nodes(self) -> list[str]:
        """Celdas que contienen una formula."""
        return [n for n, d in self.graph.nodes(data=True) if d.get("has_formula")]

    @property
    def input_nodes(self) -> list[str]:
        """Celdas sin formula de las que depende alguna formula."""
        return [
            n
            for n, d in self.graph.nodes(data=True)
            if not d.get("has_formula") and self.graph.out_degree(n) > 0
        ]

    @property
    def terminal_nodes(self) -> list[str]:
        """Celdas con formula de las que no depende ninguna otra."""
        return [n for n in self.formula_nodes if self.graph.out_degree(n) == 0]

    def cycles(self) -> list[list[str]]:
        """Componentes fuertemente conexos de mas de una celda, o bucles propios."""
        found: list[list[str]] = []
        for component in nx.strongly_connected_components(self.graph):
            if len(component) > 1:
                found.append(sorted(component))
            else:
                only = next(iter(component))
                if self.graph.has_edge(only, only):
                    found.append([only])
        return found

    def topological_order(self) -> list[str] | None:
        """Orden topologico, o `None` si el grafo tiene ciclos."""
        if not nx.is_directed_acyclic_graph(self.graph):
            return None
        return list(nx.topological_sort(self.graph))


def build_graph(
    inventory: WorkbookInventory,
    expanded: dict[tuple[str, str], str],
    authoritative_tables: dict[str, str] | None = None,
) -> DependencyGraph:
    """Construye el grafo a partir de las formulas ya expandidas.

    `expanded` mapea (hoja, celda) al texto de formula aplicable.
    """
    resolver = ReferenceResolver(inventory, authoritative_tables)
    graph = nx.DiGraph()
    result = DependencyGraph(graph)

    for sheet, cell in expanded:
        graph.add_node(node_id(sheet, cell), sheet=sheet, cell=cell, has_formula=True)

    for (sheet, cell), text in expanded.items():
        target = node_id(sheet, cell)
        parsed = parse(text)
        if not parsed.resolved:
            result.unresolved.append(
                {"sheet": sheet, "cell": cell, "reason": parsed.error, "formula": text}
            )
            continue

        dependencies: list[ResolvedReference] = [
            resolver.resolve(ref, sheet) for ref in parsed.references
        ]
        for name in parsed.names:
            resolved_name = resolver.resolve_name(name, sheet)
            if resolved_name is None:
                result.unresolved.append(
                    {
                        "sheet": sheet,
                        "cell": cell,
                        "reason": f"nombre definido no encontrado: {name!r}",
                        "formula": text,
                    }
                )
            else:
                dependencies.append(resolved_name)
        try:
            current_row = parse_cell(cell).row
        except CellReferenceError:
            current_row = 0
        for structured in parsed.structured_refs:
            dependencies.append(resolver.resolve_table(structured, sheet, current_row))

        for dep in dependencies:
            if dep.unresolved_reason:
                result.unresolved.append(
                    {
                        "sheet": sheet,
                        "cell": cell,
                        "reference": dep.raw,
                        "reason": dep.unresolved_reason,
                    }
                )
                continue
            if dep.truncated:
                result.truncated_ranges.append({"sheet": sheet, "cell": cell, "reference": dep.raw})
                continue
            for source in dep.cells:
                if source not in graph:
                    graph.add_node(
                        source, sheet=dep.sheet, cell=source.split("!", 1)[1], has_formula=False
                    )
                graph.add_edge(source, target)

    return result
