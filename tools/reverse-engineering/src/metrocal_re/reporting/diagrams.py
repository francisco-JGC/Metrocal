"""Diagramas Mermaid por subproceso.

Un unico diagrama con doce mil nodos es ilegible y, por tanto, inutil. Se
generan diagramas acotados: uno de hojas y uno por subproceso documentado,
cada uno con un numero de nodos manejable.
"""

from __future__ import annotations

from collections import Counter

import networkx as nx

#: Numero maximo de nodos por diagrama. Por encima, se resume.
MAX_NODES = 40


class _Ids:
    """Asigna identificadores Mermaid validos y **unicos**.

    Sustituir cualquier caracter no alfanumerico por `_` colisiona:
    `+ONA_kg` y `-ONA_kg` producirian el mismo identificador y Mermaid los
    dibujaria como un solo nodo.
    """

    def __init__(self) -> None:
        self._assigned: dict[str, str] = {}
        self._used: set[str] = set()

    def __call__(self, name: str) -> str:
        existing = self._assigned.get(name)
        if existing is not None:
            return existing
        base = "".join(c if c.isalnum() else "_" for c in name).strip("_") or "n"
        if base[0].isdigit():
            base = f"n{base}"
        candidate = base
        suffix = 2
        while candidate in self._used:
            candidate = f"{base}__{suffix}"
            suffix += 1
        self._used.add(candidate)
        self._assigned[name] = candidate
        return candidate


def sheet_diagram(graph: nx.DiGraph) -> str:
    """Diagrama de dependencias entre hojas, con el peso de cada arista."""
    weights: Counter[tuple[str, str]] = Counter()
    for source, target in graph.edges():
        a = source.split("!", 1)[0]
        b = target.split("!", 1)[0]
        if a != b:
            weights[(a, b)] += 1

    ident = _Ids()
    lines = ["flowchart LR"]
    sheets = sorted({s for pair in weights for s in pair})
    for sheet in sheets:
        lines.append(f'  {ident(sheet)}["{sheet}"]')
    for (a, b), count in sorted(weights.items(), key=lambda kv: -kv[1]):
        lines.append(f"  {ident(a)} -->|{count}| {ident(b)}")
    return "\n".join(lines)


def subprocess_diagram(graph: nx.DiGraph, title: str, targets: list[str], depth: int = 1) -> str:
    """Diagrama acotado alrededor de un conjunto de celdas objetivo.

    Incluye las dependencias directas hasta `depth` niveles. Si el resultado
    supera `MAX_NODES`, se recorta y se indica explicitamente.
    """
    reverse = graph.reverse(copy=False)
    selected: set[str] = set()
    frontier = [t for t in targets if t in graph]
    for _ in range(depth + 1):
        selected.update(frontier)
        nxt: list[str] = []
        for node in frontier:
            nxt.extend(reverse.successors(node))
        frontier = nxt
        if len(selected) > MAX_NODES * 4:
            break

    truncated = len(selected) > MAX_NODES
    if truncated:
        # Se priorizan los nodos con mas conexiones dentro del subconjunto.
        selected = set(sorted(selected, key=lambda n: -graph.degree(n))[:MAX_NODES])

    ident = _Ids()
    lines = [f"%% {title}", "flowchart TD"]
    for node in sorted(selected):
        lines.append(f'  {ident(node)}["{node}"]')
    for source, target in graph.edges():
        if source in selected and target in selected:
            lines.append(f"  {ident(source)} --> {ident(target)}")
    if truncated:
        lines.append(f'  nota["diagrama recortado a {MAX_NODES} nodos de mayor conectividad"]')
    return "\n".join(lines)
