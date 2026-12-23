"""Traslacion de referencias y expansion de formulas compartidas.

OOXML almacena una formula compartida **una sola vez**, en la celda ancla, y
el resto del grupo solo guarda un desplazamiento. Para inventariar el metodo
hay que reconstruir el texto de cada celda, respetando:

- referencias relativas, que se desplazan;
- referencias absolutas (`$A$1`), que no;
- referencias mixtas (`$A1`, `A$1`), que se desplazan solo en un eje;
- hojas calificadas, nombres definidos y referencias de tabla, que no cambian;
- los limites de la hoja: una referencia desplazada fuera del rango valido se
  convierte en `#REF!`, igual que haria Excel.

La reescritura se hace sobre los **lexemas**, no sobre el texto con
expresiones regulares: asi una cadena de texto que contenga `A1` no se
confunde con una referencia.
"""

from __future__ import annotations

import re
from dataclasses import dataclass

from metrocal_re.formula.lexer import tokenize
from metrocal_re.formula.tokens import TokenKind

#: Limites de una hoja de calculo moderna.
MAX_COLUMN = 16384  # XFD
MAX_ROW = 1_048_576

_A1_PART = re.compile(r"^(\$?)([A-Za-z]{1,3})(\$?)([0-9]{1,7})$")


class CellReferenceError(ValueError):
    """La referencia no tiene forma A1 analizable."""


@dataclass(frozen=True, slots=True)
class CellRef:
    """Referencia a una celda, con sus marcadores de absoluto."""

    column: int
    row: int
    column_absolute: bool
    row_absolute: bool

    def shifted(self, row_delta: int, column_delta: int) -> CellRef | None:
        """Devuelve la referencia desplazada, o `None` si sale de la hoja."""
        column = self.column if self.column_absolute else self.column + column_delta
        row = self.row if self.row_absolute else self.row + row_delta
        if not (1 <= column <= MAX_COLUMN and 1 <= row <= MAX_ROW):
            return None
        return CellRef(column, row, self.column_absolute, self.row_absolute)

    def render(self) -> str:
        """Texto A1 de la referencia."""
        col = "$" if self.column_absolute else ""
        row = "$" if self.row_absolute else ""
        return f"{col}{column_letter(self.column)}{row}{self.row}"


def column_index(letters: str) -> int:
    """Convierte `A` en 1, `AA` en 27."""
    value = 0
    for char in letters.upper():
        value = value * 26 + (ord(char) - ord("A") + 1)
    return value


def column_letter(index: int) -> str:
    """Convierte 1 en `A`, 27 en `AA`."""
    letters = ""
    while index > 0:
        index, remainder = divmod(index - 1, 26)
        letters = chr(ord("A") + remainder) + letters
    return letters


def parse_cell(text: str) -> CellRef:
    """Analiza una referencia A1 individual.

    Raises:
        CellReferenceError: si el texto no es una referencia de celda.
    """
    match = _A1_PART.match(text)
    if match is None:
        raise CellReferenceError(f"referencia no analizable: {text!r}")
    col_abs, letters, row_abs, digits = match.groups()
    return CellRef(column_index(letters), int(digits), col_abs == "$", row_abs == "$")


def shift_reference(raw: str, row_delta: int, column_delta: int) -> str:
    """Desplaza una referencia completa, conservando hoja y rango.

    Devuelve `#REF!` en la parte que quede fuera de la hoja, igual que Excel.
    Las referencias de columna o fila completas (`A:A`, `3:7`) se devuelven
    sin tocar: su traslacion exigiria conocer el contexto y el inventario no
    contiene ninguna en el piloto.
    """
    if row_delta == 0 and column_delta == 0:
        return raw

    prefix, _, body = raw.rpartition("!")
    sheet_prefix = f"{prefix}!" if prefix else ""

    parts = body.split(":")
    rendered: list[str] = []
    for part in parts:
        try:
            cell = parse_cell(part)
        except CellReferenceError:
            # Columna o fila completa: se conserva literal.
            return raw
        moved = cell.shifted(row_delta, column_delta)
        rendered.append("#REF!" if moved is None else moved.render())

    return sheet_prefix + ":".join(rendered)


def translate(formula: str, row_delta: int, column_delta: int) -> str:
    """Reescribe una formula desplazando solo sus referencias relativas."""
    if row_delta == 0 and column_delta == 0:
        return formula

    pieces: list[str] = []
    for token in tokenize(formula):
        if token.kind is TokenKind.EOF:
            continue
        if token.kind is TokenKind.REFERENCE:
            pieces.append(shift_reference(token.text, row_delta, column_delta))
        else:
            pieces.append(token.text)
    return "".join(pieces)


@dataclass(frozen=True, slots=True)
class ExpandedFormula:
    """Formula reconstruida para una celda concreta."""

    sheet: str
    cell: str
    kind: str
    #: Texto tal como aparece en el XML, vacio en las celdas seguidoras.
    literal: str | None
    #: Texto reconstruido y aplicable a esta celda.
    expanded: str
    anchor: str | None
    row_offset: int
    column_offset: int
    shared_index: str | None
    note: str | None = None

    def to_dict(self) -> dict[str, object]:
        """Representacion serializable."""
        return {
            "sheet": self.sheet,
            "cell": self.cell,
            "type": self.kind,
            "literal": self.literal,
            "expanded": self.expanded,
            "anchor": self.anchor,
            "row_offset": self.row_offset,
            "column_offset": self.column_offset,
            "shared_index": self.shared_index,
            "note": self.note,
        }
