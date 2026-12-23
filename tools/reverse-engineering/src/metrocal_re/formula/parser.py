"""Analizador sintactico descendente recursivo de formulas de Excel.

Precedencia implementada, de menor a mayor, conforme al comportamiento real
de Excel:

1. comparacion `= <> < <= > >=`
2. concatenacion `&`
3. suma y resta `+ -`
4. multiplicacion y division `* /`
5. potencia `^` (asociativa por la **izquierda**, a diferencia de la notacion
   matematica habitual)
6. porcentaje `%` (sufijo)
7. unario `- +` (en Excel `-2^2` vale 4: el unario liga mas fuerte que `^`)

Cuando una expresion no puede analizarse, **no se inventa nada**: se devuelve
una `ParsedFormula` con `error` y el texto original intacto.
"""

from __future__ import annotations

from metrocal_re.formula.ast import (
    ArrayLiteral,
    Binary,
    Boolean,
    ErrorLiteral,
    FunctionCall,
    Name,
    Node,
    Number,
    ParsedFormula,
    Reference,
    StructuredReference,
    Text,
    Unary,
)
from metrocal_re.formula.lexer import LexError, significant, tokenize
from metrocal_re.formula.tokens import Token, TokenKind

_COMPARISON = {"=", "<>", "<", "<=", ">", ">="}
_ADDITIVE = {"+", "-"}
_MULTIPLICATIVE = {"*", "/"}

#: Profundidad maxima de anidamiento. Las formulas del piloto no se acercan.
MAX_DEPTH = 128


class ParseError(ValueError):
    """La formula no pudo analizarse."""

    def __init__(self, message: str, position: int) -> None:
        super().__init__(f"{message} (posicion {position})")
        self.position = position


class _Parser:
    def __init__(self, tokens: list[Token]) -> None:
        self.tokens = tokens
        self.pos = 0
        self.depth = 0
        self.functions: set[str] = set()
        self.references: list[Reference] = []
        self.names: set[str] = set()
        self.structured: set[str] = set()
        self.structured_refs: list[StructuredReference] = []

    # -- utilidades ---------------------------------------------------------

    @property
    def current(self) -> Token:
        return self.tokens[self.pos]

    def advance(self) -> Token:
        token = self.tokens[self.pos]
        if token.kind is not TokenKind.EOF:
            self.pos += 1
        return token

    def expect(self, kind: TokenKind, description: str) -> Token:
        if self.current.kind is not kind:
            raise ParseError(
                f"se esperaba {description} y se encontro {self.current.text!r}",
                self.current.start,
            )
        return self.advance()

    def _enter(self) -> None:
        self.depth += 1
        if self.depth > MAX_DEPTH:
            raise ParseError("anidamiento excesivo", self.current.start)

    def _leave(self) -> None:
        self.depth -= 1

    # -- gramatica ----------------------------------------------------------

    def parse(self) -> Node:
        node = self.comparison()
        if self.current.kind is not TokenKind.EOF:
            raise ParseError(f"texto sobrante {self.current.text!r}", self.current.start)
        return node

    def comparison(self) -> Node:
        self._enter()
        node = self.concatenation()
        while self.current.kind is TokenKind.OPERATOR and self.current.text in _COMPARISON:
            op = self.advance().text
            node = Binary(op, node, self.concatenation())
        self._leave()
        return node

    def concatenation(self) -> Node:
        node = self.additive()
        while self.current.kind is TokenKind.OPERATOR and self.current.text == "&":
            self.advance()
            node = Binary("&", node, self.additive())
        return node

    def additive(self) -> Node:
        node = self.multiplicative()
        while self.current.kind is TokenKind.OPERATOR and self.current.text in _ADDITIVE:
            op = self.advance().text
            node = Binary(op, node, self.multiplicative())
        return node

    def multiplicative(self) -> Node:
        node = self.exponent()
        while self.current.kind is TokenKind.OPERATOR and self.current.text in _MULTIPLICATIVE:
            op = self.advance().text
            node = Binary(op, node, self.exponent())
        return node

    def exponent(self) -> Node:
        # Excel asocia la potencia por la izquierda: 2^3^2 == (2^3)^2 == 64.
        node = self.unary()
        while self.current.kind is TokenKind.OPERATOR and self.current.text == "^":
            self.advance()
            node = Binary("^", node, self.unary())
        return node

    def unary(self) -> Node:
        if self.current.kind is TokenKind.OPERATOR and self.current.text in _ADDITIVE:
            op = self.advance().text
            return Unary(op, self.unary())
        return self.postfix()

    def postfix(self) -> Node:
        node = self.primary()
        while self.current.kind is TokenKind.OPERATOR and self.current.text in ("%", "#"):
            op = self.advance().text
            node = Unary(op, node)
        return node

    def primary(self) -> Node:
        self._enter()
        try:
            token = self.current

            if token.kind is TokenKind.NUMBER:
                self.advance()
                return Number(token.text)

            if token.kind is TokenKind.STRING:
                self.advance()
                # Se retiran las comillas externas y se desescapan las internas.
                return Text(token.text[1:-1].replace('""', '"'))

            if token.kind is TokenKind.BOOLEAN:
                self.advance()
                return Boolean(token.text.upper() == "TRUE")

            if token.kind is TokenKind.ERROR:
                self.advance()
                return ErrorLiteral(token.text)

            if token.kind is TokenKind.REFERENCE:
                self.advance()
                reference = _build_reference(token.text)
                self.references.append(reference)
                return reference

            if token.kind is TokenKind.STRUCTURED:
                self.advance()
                table = token.text.split("[", 1)[0]
                self.structured.add(table)
                structured = StructuredReference(token.text, table)
                self.structured_refs.append(structured)
                return structured

            if token.kind is TokenKind.LPAREN:
                self.advance()
                node = self.comparison()
                self.expect(TokenKind.RPAREN, "`)`")
                return node

            if token.kind is TokenKind.LBRACE:
                return self.array_literal()

            if token.kind is TokenKind.NAME:
                self.advance()
                if self.current.kind is TokenKind.LPAREN:
                    return self.function_call(token)
                self.names.add(token.text)
                return Name(token.text)

            raise ParseError(f"no se esperaba {token.text!r}", token.start)
        finally:
            self._leave()

    def function_call(self, name_token: Token) -> Node:
        self.expect(TokenKind.LPAREN, "`(`")
        raw_name = name_token.text
        # `_xlfn.` marca funciones posteriores a Excel 2007; el nombre
        # semantico es el que va detras.
        normalized = raw_name.removeprefix("_xlfn.").removeprefix("_xlws.").upper()
        self.functions.add(normalized)

        arguments: list[Node | None] = []
        if self.current.kind is not TokenKind.RPAREN:
            while True:
                # Excel admite argumentos omitidos: `IF(A1,,"no")`.
                if self.current.kind in (TokenKind.COMMA, TokenKind.RPAREN):
                    arguments.append(None)
                else:
                    arguments.append(self.comparison())
                if self.current.kind is TokenKind.COMMA:
                    self.advance()
                    continue
                break
        self.expect(TokenKind.RPAREN, "`)`")
        return FunctionCall(normalized, raw_name, tuple(arguments))

    def array_literal(self) -> Node:
        self.expect(TokenKind.LBRACE, "`{`")
        rows: list[tuple[Node, ...]] = []
        current: list[Node] = []
        if self.current.kind is not TokenKind.RBRACE:
            while True:
                current.append(self.comparison())
                if self.current.kind is TokenKind.COMMA:
                    self.advance()
                    continue
                if self.current.kind is TokenKind.SEMICOLON:
                    self.advance()
                    rows.append(tuple(current))
                    current = []
                    continue
                break
        rows.append(tuple(current))
        self.expect(TokenKind.RBRACE, "`}`")
        return ArrayLiteral(tuple(rows))


def _build_reference(raw: str) -> Reference:
    """Descompone una referencia en hoja, extremo inicial y extremo final."""
    sheet: str | None = None
    body = raw
    if "!" in raw:
        sheet_part, body = raw.rsplit("!", 1)
        sheet = sheet_part.strip("'").replace("''", "'")
    if ":" in body:
        start, end = body.split(":", 1)
        return Reference(raw, sheet, start, end)
    return Reference(raw, sheet, body, None)


def parse(formula: str) -> ParsedFormula:
    """Analiza una formula y devuelve su AST con los indices derivados.

    Nunca lanza: un fallo se devuelve en `ParsedFormula.error` con el texto
    original intacto, para poder inventariar las expresiones no resueltas.
    """
    try:
        tokens = significant(tokenize(formula))
    except LexError as exc:
        return ParsedFormula(source=formula, root=None, error=str(exc))

    parser = _Parser(tokens)
    try:
        root = parser.parse()
    except (ParseError, RecursionError) as exc:
        return ParsedFormula(
            source=formula,
            root=None,
            error=str(exc),
            functions=parser.functions,
            references=parser.references,
            names=parser.names,
            structured=parser.structured,
            structured_refs=parser.structured_refs,
        )

    return ParsedFormula(
        source=formula,
        root=root,
        functions=parser.functions,
        references=parser.references,
        names=parser.names,
        structured=parser.structured,
        structured_refs=parser.structured_refs,
    )
