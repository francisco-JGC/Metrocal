"""Analisis de las cinco variantes de certificado.

Las variantes no se distinguen solo por lo que muestran: cambian la celda de
origen, el numero de decimales y la presencia de una segunda tabla. Este
modulo extrae esos hechos de las formulas, sin suponer que la diferencia es
visual.

Advertencia conservada en todos los artefactos: `FIXED` devuelve **texto**, no
un numero. Un valor formateado no es un resultado de calculo.
"""

from __future__ import annotations

import re
from collections import Counter
from collections.abc import Iterator
from dataclasses import dataclass, field

from metrocal_re.formula.ast import FunctionCall, Node, Reference
from metrocal_re.formula.parser import parse

#: Las cinco hojas de presentacion del piloto.
PROFILES: tuple[str, ...] = ("+ONA_kg", "+ONA_lb&kg", "+ONA_kg&lb", "-ONA_lb&kg", "-ONA_kg")

#: Funciones que convierten un numero en texto con formato.
FORMATTING_FUNCTIONS = frozenset({"FIXED", "TEXT", "CONCATENATE", "DOLLAR"})

#: Funciones que convierten magnitudes.
CONVERSION_FUNCTIONS = frozenset({"CONVERT"})

#: Factores de conversion que Metrocal pide no unificar en silencio.
CONVERSION_CONSTANTS = ("453.592", "0.453592", "2.20462", "0.0022")

#: Referencia a la segunda tabla de resultados, que vive en la hoja `kU(E)`
#: entre las filas 36 y 46. Debe estar calificada con la hoja.
_SECOND_RESULTS_TABLE = re.compile(r"'?kU\(E\)'?!\$?[A-Z]{1,2}\$?(?:3[6-9]|4[0-6])\b")


@dataclass
class CertificateField:
    """Un campo publicado en una hoja de certificado."""

    profile: str
    cell: str
    formula: str
    formatting: list[str] = field(default_factory=list)
    conversions: list[str] = field(default_factory=list)
    constants: list[str] = field(default_factory=list)
    sources: list[str] = field(default_factory=list)
    decimals: str | None = None
    produces_text: bool = False

    def to_dict(self) -> dict[str, object]:
        """Representacion serializable."""
        return {
            "profile": self.profile,
            "cell": self.cell,
            "reference": f"{self.profile}!{self.cell}",
            "formula": self.formula,
            "formatting_functions": self.formatting,
            "conversion_functions": self.conversions,
            "conversion_constants": self.constants,
            "source_references": self.sources,
            "decimals_argument": self.decimals,
            "produces_text": self.produces_text,
        }


def _walk(node: Node | None) -> Iterator[Node]:
    """Recorre el AST en profundidad."""
    if node is None:
        return
    yield node
    for attribute in ("arguments", "rows"):
        children = getattr(node, attribute, None)
        if children:
            for child in children:
                if isinstance(child, tuple):
                    for inner in child:
                        yield from _walk(inner)
                else:
                    yield from _walk(child)
    for attribute in ("operand", "left", "right"):
        child = getattr(node, attribute, None)
        if child is not None:
            yield from _walk(child)


def analyze_field(profile: str, cell: str, formula: str) -> CertificateField:
    """Extrae de una formula de certificado sus reglas de presentacion."""
    parsed = parse(formula)
    result = CertificateField(profile=profile, cell=cell, formula=formula)
    if not parsed.resolved:
        return result

    for node in _walk(parsed.root):
        if isinstance(node, FunctionCall):
            if node.name in FORMATTING_FUNCTIONS:
                result.formatting.append(node.name)
                result.produces_text = True
                # `FIXED(valor, decimales)`: el segundo argumento define el
                # redondeo de presentacion.
                if node.name == "FIXED" and len(node.arguments) > 1:
                    from metrocal_re.formula.render import render

                    second = node.arguments[1]
                    if second is not None:
                        result.decimals = render(second)
            if node.name in CONVERSION_FUNCTIONS:
                result.conversions.append(node.name)
        if isinstance(node, Reference):
            result.sources.append(node.raw)

    for constant in CONVERSION_CONSTANTS:
        if re.search(rf"(?<![0-9.]){re.escape(constant)}(?![0-9])", formula):
            result.constants.append(constant)

    return result


@dataclass
class ProfileSummary:
    """Resumen de una variante de certificado."""

    profile: str
    fields: list[CertificateField] = field(default_factory=list)

    @property
    def second_table_from_engine(self) -> int:
        """Referencias a la segunda tabla de resultados de `kU(E)` (filas 36-46).

        La deteccion exige que la referencia apunte **a la hoja `kU(E)`**: una
        referencia a la fila 40 de la propia hoja de certificado no prueba
        nada. Con el criterio laxo, los cinco perfiles parecian usar segunda
        tabla, en contra de lo documentado por Metrocal.
        """
        return sum(1 for f in self.fields for s in f.sources if _SECOND_RESULTS_TABLE.search(s))

    @property
    def uses_second_table(self) -> bool:
        """Indica si la variante publica una segunda tabla de resultados."""
        return self.second_table_from_engine > 0 or bool(
            {fn for f in self.fields for fn in f.conversions}
        )

    @property
    def second_table_mechanism(self) -> str:
        """Como se obtiene la segunda tabla, cuando existe.

        Distinguir el mecanismo importa: tomar los valores ya calculados por
        el motor no es lo mismo que convertirlos en la hoja de presentacion.
        """
        from_engine = self.second_table_from_engine
        converts = {fn for f in self.fields for fn in f.conversions}
        constants = {c for f in self.fields for c in f.constants}
        if from_engine and converts:
            return "mixto: valores de kU(E) filas 36-46 y conversion en la hoja"
        if from_engine:
            return "valores calculados en kU(E), filas 36-46"
        if converts:
            return f"conversion en la hoja de presentacion con {sorted(converts)}"
        if constants:
            return f"conversion con factores literales {sorted(constants)}"
        return "sin segunda tabla"

    def to_dict(self) -> dict[str, object]:
        """Representacion serializable."""
        formatting = Counter(fn for f in self.fields for fn in f.formatting)
        return {
            "profile": self.profile,
            "fields_total": len(self.fields),
            "fields_producing_text": sum(1 for f in self.fields if f.produces_text),
            "formatting_functions": dict(formatting),
            "conversion_functions": sorted({fn for f in self.fields for fn in f.conversions}),
            "conversion_constants": sorted({c for f in self.fields for c in f.constants}),
            "uses_second_table": self.uses_second_table,
            "second_table_mechanism": self.second_table_mechanism,
            "references_to_engine_second_table": self.second_table_from_engine,
            "decimals_arguments": sorted(
                {f.decimals for f in self.fields if f.decimals is not None}
            ),
            "fields": [f.to_dict() for f in self.fields],
        }


def analyze_profiles(
    formulas: list[tuple[str, str, str]],
) -> dict[str, ProfileSummary]:
    """Analiza las cinco variantes a partir de (hoja, celda, formula)."""
    summaries = {name: ProfileSummary(profile=name) for name in PROFILES}
    for sheet, cell, text in formulas:
        if sheet not in summaries:
            continue
        summaries[sheet].fields.append(analyze_field(sheet, cell, text))
    for summary in summaries.values():
        summary.fields.sort(key=lambda f: f.cell)
    return summaries


def comparison_matrix(summaries: dict[str, ProfileSummary]) -> list[dict[str, object]]:
    """Matriz comparativa de las cinco variantes, celda a celda.

    Permite ver de un vistazo que celdas difieren entre perfiles y en que:
    origen distinto, decimales distintos o ausencia del campo.
    """
    cells = sorted({f.cell for s in summaries.values() for f in s.fields})
    rows: list[dict[str, object]] = []
    for cell in cells:
        row: dict[str, object] = {"cell": cell}
        values: list[str] = []
        for profile in PROFILES:
            match = next((f for f in summaries[profile].fields if f.cell == cell), None)
            if match is None:
                row[profile] = None
                values.append("(ausente)")
            else:
                row[profile] = {
                    "formula": match.formula,
                    "decimals": match.decimals,
                    "sources": match.sources[:4],
                }
                values.append(f"{match.formula}")
        row["identical_across_profiles"] = len(set(values)) == 1
        rows.append(row)
    return rows
