"""Lexemas del lenguaje de formulas de Excel.

El analisis lexico es la base de todo lo demas: expansion de formulas
compartidas, AST, grafo de dependencias y catalogo de funciones. Por eso se
hace con un tokenizador real y no con expresiones regulares sobre el texto
completo, que no distinguen una referencia dentro de una cadena de texto de
una referencia real.
"""

from __future__ import annotations

from dataclasses import dataclass
from enum import Enum, auto


class TokenKind(Enum):
    """Tipo de lexema."""

    NUMBER = auto()
    STRING = auto()
    BOOLEAN = auto()
    ERROR = auto()
    #: Referencia a celda o rango, con hoja opcional: `A1`, `$B$2`, `Hoja!C3:D4`.
    REFERENCE = auto()
    #: Referencia estructurada de tabla: `tblPatron[Columna]`.
    STRUCTURED = auto()
    #: Nombre definido o nombre de funcion (se distingue en el parser).
    NAME = auto()
    OPERATOR = auto()
    LPAREN = auto()
    RPAREN = auto()
    LBRACE = auto()
    RBRACE = auto()
    #: Separador de argumentos.
    COMMA = auto()
    #: Separador de filas en un literal de matriz.
    SEMICOLON = auto()
    WHITESPACE = auto()
    EOF = auto()


@dataclass(frozen=True, slots=True)
class Token:
    """Lexema con su posicion en el texto original."""

    kind: TokenKind
    text: str
    start: int
    end: int

    def __str__(self) -> str:
        return self.text


#: Valores de error de Excel. `#N/A` debe probarse antes que `#NAME?`.
ERROR_LITERALS = (
    "#NULL!",
    "#DIV/0!",
    "#VALUE!",
    "#REF!",
    "#NAME?",
    "#NUM!",
    "#N/A",
    "#GETTING_DATA",
    "#SPILL!",
    "#CALC!",
)

#: Operadores, de mas largo a mas corto para que el lexer no los parta.
OPERATORS = ("<>", "<=", ">=", "=", "<", ">", "+", "-", "*", "/", "^", "&", "%", ":", "@", "#")
