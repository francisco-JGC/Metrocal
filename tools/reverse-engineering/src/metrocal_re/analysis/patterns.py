"""Normalizacion de algoritmos repetidos.

Miles de celdas de Excel aplican un punado de algoritmos a filas, puntos de
calibracion o patrones distintos. Agruparlas por **esqueleto** —misma
estructura, referencias abstraidas— convierte 9 264 celdas en un conjunto
reducido de algoritmos parametrizables.

El objetivo es una especificacion matematica generica. No se generan miles de
funciones, una por celda.
"""

from __future__ import annotations

from dataclasses import dataclass, field

from metrocal_re.formula.parser import parse
from metrocal_re.formula.render import skeleton


@dataclass
class AlgorithmGroup:
    """Conjunto de celdas que aplican el mismo algoritmo."""

    identifier: str
    shape: str
    instances: list[dict[str, str]] = field(default_factory=list)
    sheets: set[str] = field(default_factory=set)
    functions: set[str] = field(default_factory=set)

    @property
    def size(self) -> int:
        """Numero de celdas que comparten el algoritmo."""
        return len(self.instances)

    def to_dict(self, max_instances: int = 25) -> dict[str, object]:
        """Representacion serializable, con las instancias acotadas."""
        return {
            "id": self.identifier,
            "shape": self.shape,
            "instances_total": self.size,
            "sheets": sorted(self.sheets),
            "functions": sorted(self.functions),
            "instances_sample": self.instances[:max_instances],
            "instances_truncated": max(0, self.size - max_instances),
        }


def group_algorithms(
    formulas: list[tuple[str, str, str]], minimum: int = 1
) -> list[AlgorithmGroup]:
    """Agrupa (hoja, celda, formula) por esqueleto de algoritmo.

    Devuelve los grupos ordenados de mayor a menor numero de instancias.
    """
    buckets: dict[str, AlgorithmGroup] = {}
    for sheet, cell, text in formulas:
        parsed = parse(text)
        if not parsed.resolved or parsed.root is None:
            continue
        shape = skeleton(parsed.root)
        group = buckets.get(shape)
        if group is None:
            group = AlgorithmGroup(identifier=f"ALG-{len(buckets) + 1:04d}", shape=shape)
            buckets[shape] = group
        group.instances.append({"sheet": sheet, "cell": cell, "formula": text})
        group.sheets.add(sheet)
        group.functions |= parsed.functions

    groups = [g for g in buckets.values() if g.size >= minimum]
    groups.sort(key=lambda g: (-g.size, g.shape))
    # Se renumeran para que el identificador refleje la importancia del grupo.
    for index, group in enumerate(groups, start=1):
        group.identifier = f"ALG-{index:04d}"
    return groups


def coverage(groups: list[AlgorithmGroup]) -> dict[str, object]:
    """Resumen de cuanta superficie cubren los algoritmos mas repetidos."""
    total = sum(g.size for g in groups)
    cumulative = 0
    needed_for_80 = 0
    for index, group in enumerate(groups, start=1):
        cumulative += group.size
        if needed_for_80 == 0 and total and cumulative / total >= 0.80:
            needed_for_80 = index
    return {
        "formulas_agrupadas": total,
        "algoritmos_distintos": len(groups),
        "algoritmos_para_cubrir_80_por_ciento": needed_for_80,
        "instancias_del_mayor_grupo": groups[0].size if groups else 0,
    }
