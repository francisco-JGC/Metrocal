"""Analisis de referencias de hoja de calculo.

Las referencias (`A1`, `$B$23`, `Hoja2!C4:C9`) se extraen de las formulas para
construir el grafo de dependencias del libro original. En la plataforma estas
referencias se conservan **solo como evidencia de procedencia**: las variables
del motor usan identificadores semanticos.
"""

from __future__ import annotations

import re
from dataclasses import dataclass

#: Referencia a una celda o rango, con hoja opcional.
#: Admite hojas entre comillas simples (`'Hoja con espacios'!A1`).
_REFERENCE_PATTERN = re.compile(
    r"""
    (?:(?P<sheet>'[^']+'|[A-Za-z_][\w.]*)!)?   # hoja opcional
    (?P<start>\$?[A-Z]{1,3}\$?\d{1,7})          # celda inicial
    (?::(?P<end>\$?[A-Z]{1,3}\$?\d{1,7}))?      # celda final de un rango
    """,
    re.VERBOSE,
)

#: Cadenas de texto dentro de una formula. Se eliminan antes de buscar
#: referencias para no confundir literales como "A1" con una celda.
_STRING_LITERAL = re.compile(r'"(?:[^"]|"")*"')


@dataclass(frozen=True, slots=True)
class CellReference:
    """Referencia normalizada a una celda o rango."""

    sheet: str | None
    start: str
    end: str | None

    @property
    def is_range(self) -> bool:
        """Indica si la referencia abarca mas de una celda."""
        return self.end is not None

    def normalized(self) -> str:
        """Forma canonica sin marcadores de referencia absoluta."""
        start = self.start.replace("$", "")
        text = start if self.end is None else f"{start}:{self.end.replace('$', '')}"
        return text if self.sheet is None else f"{self.sheet}!{text}"


def strip_string_literals(formula: str) -> str:
    """Sustituye los literales de texto por espacios del mismo tamano."""
    return _STRING_LITERAL.sub(lambda m: " " * len(m.group(0)), formula)


def extract_references(formula: str) -> list[CellReference]:
    """Extrae las referencias de una formula, en orden de aparicion y sin repetir."""
    cleaned = strip_string_literals(formula)
    seen: set[str] = set()
    references: list[CellReference] = []

    for match in _REFERENCE_PATTERN.finditer(cleaned):
        sheet = match.group("sheet")
        if sheet is not None:
            sheet = sheet.strip("'")
        reference = CellReference(sheet=sheet, start=match.group("start"), end=match.group("end"))
        key = reference.normalized()
        if key not in seen:
            seen.add(key)
            references.append(reference)

    return references


def looks_like_cell_reference(identifier: str) -> bool:
    """Indica si un identificador tiene forma de celda (`A1`, `BC23`).

    El motor rechaza estos nombres como identificadores de variable; la misma
    comprobacion existe en `calculation-dsl` y debe mantenerse equivalente.
    """
    return re.fullmatch(r"[A-Za-z]{1,3}\d{1,7}", identifier) is not None
