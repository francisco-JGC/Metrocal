"""Catalogo de funciones de Excel utilizadas por el metodo.

Registra frecuencia y ubicacion de cada funcion. Es el insumo directo de los
requisitos del motor: solo hay que implementar lo que el metodo usa
realmente, no el catalogo entero de Excel.
"""

from __future__ import annotations

from collections import Counter, defaultdict
from dataclasses import dataclass, field


@dataclass
class FunctionUsage:
    """Uso de una funcion concreta."""

    name: str
    count: int = 0
    sheets: Counter[str] = field(default_factory=Counter)
    examples: list[str] = field(default_factory=list)

    def to_dict(self) -> dict[str, object]:
        """Representacion serializable."""
        return {
            "name": self.name,
            "count": self.count,
            "sheets": dict(self.sheets.most_common()),
            "examples": self.examples[:3],
        }


def build_catalog(
    entries: list[tuple[str, str, set[str], str]],
) -> dict[str, FunctionUsage]:
    """Construye el catalogo a partir de (hoja, celda, funciones, formula)."""
    catalog: dict[str, FunctionUsage] = defaultdict(lambda: FunctionUsage(name=""))
    for sheet, cell, functions, formula in entries:
        for name in functions:
            usage = catalog[name]
            usage.name = name
            usage.count += 1
            usage.sheets[sheet] += 1
            if len(usage.examples) < 3:
                usage.examples.append(f"{sheet}!{cell}: {formula[:120]}")
    return dict(sorted(catalog.items(), key=lambda kv: -kv[1].count))
