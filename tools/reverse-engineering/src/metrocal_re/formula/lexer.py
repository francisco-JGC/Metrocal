"""Tokenizador de formulas de Excel.

Reconoce el lexico real del lenguaje, incluidas las particularidades que
rompen cualquier analisis por expresiones regulares:

- Cadenas con la comilla doble escapada duplicandola, al estilo de Excel.
- Nombres de hoja entrecomillados con espacios o parentesis (`'kU(E)'!A1`).
- Referencias absolutas, relativas y mixtas (`$A$1`, `A$1`, `$A1`).
- Valores de error (`#VALUE!`, `#N/A`).
- Funciones con prefijo de version (`_xlfn.STDEV.S`).
- Referencias estructuradas de tabla (`tblPatron[[#Datos],[Clase]]`).
"""

from __future__ import annotations

import re

from metrocal_re.formula.tokens import ERROR_LITERALS, OPERATORS, Token, TokenKind


class LexError(ValueError):
    """La formula contiene un lexema que no pertenece al lenguaje."""

    def __init__(self, message: str, position: int) -> None:
        super().__init__(f"{message} (posicion {position})")
        self.position = position


#: Numero decimal con exponente opcional.
_NUMBER = re.compile(r"\d+(\.\d*)?([eE][+-]?\d+)?|\.\d+([eE][+-]?\d+)?")

#: Referencia A1 con marcadores de absoluto opcionales.
_A1 = re.compile(r"\$?[A-Za-z]{1,3}\$?[0-9]{1,7}(?![A-Za-z0-9_.])")

#: Referencia de columna o fila completa: `A:A`, `$3:$7`.
_FULL_COL = re.compile(r"\$?[A-Za-z]{1,3}:\$?[A-Za-z]{1,3}(?![A-Za-z0-9_.])")
_FULL_ROW = re.compile(r"\$?[0-9]{1,7}:\$?[0-9]{1,7}")

#: Identificador: nombre definido, nombre de tabla o nombre de funcion.
#: Admite el prefijo `_xlfn.` y los puntos de `STDEV.S`.
_NAME = re.compile(r"[A-Za-z_\\À-ɏ][A-Za-z0-9_.\\À-ɏ]*")


def _read_quoted_sheet(text: str, i: int) -> int:
    """Devuelve el indice tras un nombre de hoja entrecomillado, o -1."""
    if i >= len(text) or text[i] != "'":
        return -1
    j = i + 1
    while j < len(text):
        if text[j] == "'":
            # Dos comillas seguidas son una comilla escapada dentro del nombre.
            if j + 1 < len(text) and text[j + 1] == "'":
                j += 2
                continue
            return j + 1
        j += 1
    return -1


def _read_reference(text: str, i: int) -> int:
    """Devuelve el indice final de una referencia que empieza en `i`, o -1.

    Cubre `A1`, `$A$1:$B$9`, `Hoja!A1`, `'kU(E)'!$H$12:$H$19` y rangos de
    columna o fila completas. El operador `:` se consume aqui cuando une dos
    referencias, para que el parser reciba el rango como una sola unidad.
    """
    j = i
    # Prefijo de hoja, opcionalmente entrecomillado y con libro externo.
    quoted_end = _read_quoted_sheet(text, j)
    if quoted_end != -1:
        if quoted_end < len(text) and text[quoted_end] == "!":
            j = quoted_end + 1
        else:
            return -1
    else:
        name = _NAME.match(text, j)
        if name and name.end() < len(text) and text[name.end()] == "!":
            j = name.end() + 1

    start_body = j
    for pattern in (_FULL_COL, _FULL_ROW, _A1):
        match = pattern.match(text, j)
        if match:
            j = match.end()
            break
    else:
        return -1

    # Segundo extremo de un rango `A1:B9`.
    if j < len(text) and text[j] == ":":
        tail = _A1.match(text, j + 1)
        if tail:
            j = tail.end()

    return j if j > start_body else -1


def tokenize(formula: str) -> list[Token]:
    """Convierte una formula en lexemas.

    El texto no debe incluir el `=` inicial: el inventario OOXML ya lo omite.

    Raises:
        LexError: si aparece un caracter que no pertenece al lenguaje.
    """
    tokens: list[Token] = []
    i = 0
    n = len(formula)

    while i < n:
        c = formula[i]

        if c in " \t\n\r":
            start = i
            while i < n and formula[i] in " \t\n\r":
                i += 1
            # El espacio es el operador de interseccion de rangos; se conserva
            # para que el parser pueda decidir, pero no estorba en el resto.
            tokens.append(Token(TokenKind.WHITESPACE, formula[start:i], start, i))
            continue

        if c == '"':
            start = i
            i += 1
            while i < n:
                if formula[i] == '"':
                    if i + 1 < n and formula[i + 1] == '"':
                        i += 2
                        continue
                    i += 1
                    break
                i += 1
            else:
                raise LexError("cadena de texto sin cerrar", start)
            tokens.append(Token(TokenKind.STRING, formula[start:i], start, i))
            continue

        if c == "#":
            for literal in ERROR_LITERALS:
                if formula.startswith(literal, i):
                    tokens.append(Token(TokenKind.ERROR, literal, i, i + len(literal)))
                    i += len(literal)
                    break
            else:
                # `#` tambien aparece en referencias estructuradas (`[#Datos]`)
                # y en referencias derramadas (`A1#`).
                tokens.append(Token(TokenKind.OPERATOR, "#", i, i + 1))
                i += 1
            continue

        if c.isdigit() or (c == "." and i + 1 < n and formula[i + 1].isdigit()):
            match = _NUMBER.match(formula, i)
            if match is None:  # pragma: no cover - el guardia previo lo impide
                raise LexError("numero invalido", i)
            tokens.append(Token(TokenKind.NUMBER, match.group(), i, match.end()))
            i = match.end()
            continue

        end = _read_reference(formula, i)
        if end != -1:
            tokens.append(Token(TokenKind.REFERENCE, formula[i:end], i, end))
            i = end
            continue

        if c == "'":
            # Hoja entrecomillada que no desemboca en una referencia A1:
            # puede preceder a un nombre definido con alcance de hoja.
            quoted_end = _read_quoted_sheet(formula, i)
            if quoted_end == -1:
                raise LexError("nombre de hoja sin cerrar", i)
            tokens.append(Token(TokenKind.NAME, formula[i:quoted_end], i, quoted_end))
            i = quoted_end
            continue

        name = _NAME.match(formula, i)
        if name:
            word = name.group()
            end = name.end()
            # Referencia estructurada: el nombre va seguido de `[`.
            if end < n and formula[end] == "[":
                depth = 0
                j = end
                while j < n:
                    if formula[j] == "[":
                        depth += 1
                    elif formula[j] == "]":
                        depth -= 1
                        if depth == 0:
                            j += 1
                            break
                    j += 1
                tokens.append(Token(TokenKind.STRUCTURED, formula[i:j], i, j))
                i = j
                continue
            upper = word.upper()
            kind = TokenKind.BOOLEAN if upper in ("TRUE", "FALSE") else TokenKind.NAME
            tokens.append(Token(kind, word, i, end))
            i = end
            continue

        if c == "(":
            tokens.append(Token(TokenKind.LPAREN, c, i, i + 1))
            i += 1
            continue
        if c == ")":
            tokens.append(Token(TokenKind.RPAREN, c, i, i + 1))
            i += 1
            continue
        if c == "{":
            tokens.append(Token(TokenKind.LBRACE, c, i, i + 1))
            i += 1
            continue
        if c == "}":
            tokens.append(Token(TokenKind.RBRACE, c, i, i + 1))
            i += 1
            continue
        if c == ",":
            tokens.append(Token(TokenKind.COMMA, c, i, i + 1))
            i += 1
            continue
        if c == ";":
            tokens.append(Token(TokenKind.SEMICOLON, c, i, i + 1))
            i += 1
            continue

        for op in OPERATORS:
            if formula.startswith(op, i):
                tokens.append(Token(TokenKind.OPERATOR, op, i, i + len(op)))
                i += len(op)
                break
        else:
            raise LexError(f"caracter no reconocido {c!r}", i)

    tokens.append(Token(TokenKind.EOF, "", n, n))
    return tokens


def significant(tokens: list[Token]) -> list[Token]:
    """Filtra los espacios en blanco."""
    return [t for t in tokens if t.kind is not TokenKind.WHITESPACE]
