"""Traduccion de formulas de Excel al DSL del motor.

Convierte el AST extraido en la fase 1 en una expresion del DSL. Las reglas:

- Las referencias de celda se sustituyen por **identificadores tecnicos
  estables** (`c_calibracion_f24`). El motor rechaza identificadores con forma
  de celda, y el significado metrologico todavia no esta confirmado: el
  metrologo renombrara despues desde el configurador.
- Las funciones se traducen por un mapa explicito. Una funcion **sin
  equivalente no se inventa**: la variable se marca como no traducible y
  conserva su formula original.
- Lo que no se puede traducir se declara. Nunca se sustituye por una
  constante para que el metodo ejecute.
"""

from __future__ import annotations

import re
import unicodedata
from dataclasses import dataclass, field

from metrocal_re.formula.ast import (
    ArrayLiteral,
    Binary,
    Boolean,
    ErrorLiteral,
    FunctionCall,
    Name,
    Node,
    Number,
    Reference,
    StructuredReference,
    Text,
    Unary,
)
from metrocal_re.formula.parser import parse

#: Equivalencias directas entre funciones de Excel y el catalogo del motor.
FUNCTION_MAP: dict[str, str] = {
    "IF": "si",
    "IFERROR": "si_error",
    "ABS": "abs",
    "SQRT": "raiz",
    "POWER": "potencia",
    "EXP": "exp",
    "LN": "ln",
    "LOG10": "log10",
    "MIN": "minimo",
    "MAX": "maximo",
    "SUM": "suma",
    "COUNT": "cuenta",
    "AVERAGE": "promedio",
    "STDEV.S": "desv_est_muestral",
    "STDEV.P": "desv_est_poblacional",
    "ROUND": "redondear",
    "TRUNC": "truncar",
    "FLOOR": "piso",
    "CEILING": "techo",
    "CONVERT": "convertir",
    "VLOOKUP": "buscar_v",
    "MATCH": "coincidir",
    "INDEX": "indice",
    "COUNTIF": "contar_si",
    "SUMSQ": "suma_cuadrados",
    "CONCATENATE": "concatenar",
    "FIXED": "texto_fijo",
    "SEARCH": "buscar_texto",
}

#: Funciones que **no** se portan, con el motivo. Ver la fase 1.
NOT_PORTED: dict[str, str] = {
    "NOW": "funcion volatil: el instante de emision se congela al certificar",
    "ROW": "depende de la posicion en la hoja; el motor usa indices explicitos",
    "SUBTOTAL": "su resultado depende de filas ocultas, concepto inexistente en el motor",
    "HLOOKUP": "se modela como busqueda vertical sobre la tabla transpuesta",
    "LOOKUP": "forma vectorial sin equivalente directo; revisar caso por caso",
    "CHOOSE": "sin equivalente en el catalogo actual",
    "SKEW": "sin equivalente en el catalogo actual",
    "KURT": "sin equivalente en el catalogo actual",
    "MOD": "sin equivalente en el catalogo actual",
    "LEN": "sin equivalente en el catalogo actual",
    "COUNTBLANK": "sin equivalente; el motor distingue ausente de cero de otro modo",
    "AND": "se expresa con el operador `and` del lenguaje",
    "OR": "se expresa con el operador `or` del lenguaje",
}

_NON_WORD = re.compile(r"[^a-z0-9]+")


def technical_id(sheet: str, cell: str) -> str:
    """Identificador tecnico estable para una celda.

    No es un nombre semantico: es un marcador que permite ejecutar el metodo
    mientras el responsable metrologico no confirme el significado.
    """
    normalized = unicodedata.normalize("NFKD", sheet).encode("ascii", "ignore").decode()
    slug = _NON_WORD.sub("_", normalized.lower()).strip("_")
    return f"c_{slug}_{cell.replace('$', '').lower()}"


@dataclass
class Translation:
    """Resultado de traducir una formula."""

    expression: str | None = None
    #: Identificadores tecnicos de los que depende.
    dependencies: list[str] = field(default_factory=list)
    #: Tablas de referencia usadas.
    tables: list[str] = field(default_factory=list)
    #: Motivos por los que no se pudo traducir.
    blockers: list[str] = field(default_factory=list)

    @property
    def translated(self) -> bool:
        """Indica si la formula es ejecutable por el motor."""
        return self.expression is not None and not self.blockers


class _Translator:
    def __init__(self, sheet: str, known: set[str]) -> None:
        self.sheet = sheet
        self.known = known
        self.dependencies: list[str] = []
        self.tables: list[str] = []
        self.blockers: list[str] = []

    def render(self, node: Node) -> str:
        match node:
            case Number(literal):
                return literal
            case Text(value):
                escaped = value.replace('"', '""')
                return f'"{escaped}"'
            case Boolean(value):
                return "verdadero" if value else "falso"
            case ErrorLiteral(value):
                self.blockers.append(f"la formula contiene el error literal {value}")
                return "0"
            case Reference() as reference:
                return self.reference(reference)
            case StructuredReference() as structured:
                if structured.table not in self.tables:
                    self.tables.append(structured.table)
                self.blockers.append(
                    f"referencia estructurada `{structured.raw}`: requiere mapear la "
                    "tabla y la columna a una busqueda del motor"
                )
                return "0"
            case Name(name):
                # Un nombre definido es una variable con identificador propio.
                if name not in self.dependencies:
                    self.dependencies.append(name)
                return name
            case FunctionCall() as call:
                return self.call(call)
            case Unary() as unary:
                inner = self.render(unary.operand)
                if unary.operator == "%":
                    return f"({inner} / 100)"
                if unary.operator == "#":
                    self.blockers.append("referencia derramada `#` sin equivalente")
                    return inner
                return f"({unary.operator}{inner})"
            case Binary() as binary:
                left = self.render(binary.left)
                right = self.render(binary.right)
                operator = {"&": "+"}.get(binary.operator, binary.operator)
                if binary.operator == "&":
                    return f"concatenar({left}, {right})"
                if binary.operator == "=":
                    operator = "=="
                return f"({left} {operator} {right})"
            case ArrayLiteral():
                self.blockers.append("literal de matriz sin equivalente en el DSL")
                return "0"
        self.blockers.append(f"nodo no traducible: {type(node).__name__}")
        return "0"

    def reference(self, node: Reference) -> str:
        if node.end is not None:
            self.blockers.append(
                f"rango `{node.raw}`: el motor necesita una serie declarada, no un rango de celdas"
            )
            return "0"
        sheet = node.sheet or self.sheet
        identifier = technical_id(sheet, node.start)
        if identifier not in self.known:
            self.blockers.append(f"referencia a una celda fuera del alcance: {node.raw}")
            return "0"
        if identifier not in self.dependencies:
            self.dependencies.append(identifier)
        return identifier

    def call(self, node: FunctionCall) -> str:
        if node.name in NOT_PORTED:
            self.blockers.append(f"`{node.name}` no se porta: {NOT_PORTED[node.name]}")
            return "0"
        target = FUNCTION_MAP.get(node.name)
        if target is None:
            self.blockers.append(f"funcion `{node.name}` sin equivalente en el catalogo")
            return "0"
        rendered: list[str] = []
        for argument in node.arguments:
            if argument is None:
                self.blockers.append(f"`{node.name}` usa un argumento omitido")
                rendered.append("0")
            else:
                rendered.append(self.render(argument))
        # `buscar_v` del motor exige el nombre de la tabla como texto; la
        # conversion desde un rango de Excel no es automatica.
        return f"{target}({', '.join(rendered)})"


def translate_formula(formula: str, sheet: str, known: set[str]) -> Translation:
    """Traduce una formula de Excel al DSL, o explica por que no puede."""
    parsed = parse(formula)
    if not parsed.resolved or parsed.root is None:
        return Translation(blockers=[f"la formula no se analiza: {parsed.error}"])

    translator = _Translator(sheet, known)
    expression = translator.render(parsed.root)
    if translator.blockers:
        return Translation(
            dependencies=translator.dependencies,
            tables=translator.tables,
            blockers=translator.blockers,
        )
    return Translation(
        expression=expression,
        dependencies=translator.dependencies,
        tables=translator.tables,
    )
