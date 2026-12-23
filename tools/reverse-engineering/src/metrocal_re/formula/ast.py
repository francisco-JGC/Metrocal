"""Arbol de sintaxis abstracta de una formula de Excel.

El AST es serializable y versionado: es el artefacto que alimenta el grafo de
dependencias, el catalogo de funciones y, mas adelante, la traduccion al DSL
del motor. No se interpreta ni se evalua aqui.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any

#: Version del formato del AST. Cambiarla obliga a regenerar los artefactos.
AST_VERSION = "1"


@dataclass(frozen=True, slots=True)
class Node:
    """Nodo base. Las subclases definen `kind` al serializar."""

    def to_dict(self) -> dict[str, Any]:
        """Representacion serializable del nodo."""
        raise NotImplementedError


@dataclass(frozen=True, slots=True)
class Number(Node):
    """Literal numerico, conservado como texto para no perder precision."""

    literal: str

    def to_dict(self) -> dict[str, Any]:
        return {"kind": "number", "literal": self.literal}


@dataclass(frozen=True, slots=True)
class Text(Node):
    """Literal de texto, ya sin las comillas externas."""

    value: str

    def to_dict(self) -> dict[str, Any]:
        return {"kind": "text", "value": self.value}


@dataclass(frozen=True, slots=True)
class Boolean(Node):
    """Literal logico."""

    value: bool

    def to_dict(self) -> dict[str, Any]:
        return {"kind": "boolean", "value": self.value}


@dataclass(frozen=True, slots=True)
class ErrorLiteral(Node):
    """Valor de error escrito literalmente en la formula."""

    value: str

    def to_dict(self) -> dict[str, Any]:
        return {"kind": "error", "value": self.value}


@dataclass(frozen=True, slots=True)
class Reference(Node):
    """Referencia a celda o rango, tal como aparece en el original."""

    raw: str
    sheet: str | None
    start: str
    end: str | None

    def to_dict(self) -> dict[str, Any]:
        return {
            "kind": "reference",
            "raw": self.raw,
            "sheet": self.sheet,
            "start": self.start,
            "end": self.end,
        }


@dataclass(frozen=True, slots=True)
class StructuredReference(Node):
    """Referencia estructurada de tabla, por ejemplo `tblPatron[Clase]`."""

    raw: str
    table: str

    def to_dict(self) -> dict[str, Any]:
        return {"kind": "structured_reference", "raw": self.raw, "table": self.table}


@dataclass(frozen=True, slots=True)
class Name(Node):
    """Nombre definido del libro o de una hoja."""

    name: str

    def to_dict(self) -> dict[str, Any]:
        return {"kind": "name", "name": self.name}


@dataclass(frozen=True, slots=True)
class FunctionCall(Node):
    """Llamada a una funcion de Excel."""

    #: Nombre normalizado en mayusculas y sin el prefijo `_xlfn.`.
    name: str
    #: Nombre tal como aparece en el original.
    raw_name: str
    arguments: tuple[Node | None, ...] = ()

    def to_dict(self) -> dict[str, Any]:
        return {
            "kind": "function",
            "name": self.name,
            "raw_name": self.raw_name,
            "arguments": [a.to_dict() if a is not None else None for a in self.arguments],
        }


@dataclass(frozen=True, slots=True)
class Unary(Node):
    """Operacion unaria: negacion, signo positivo o porcentaje."""

    operator: str
    operand: Node

    def to_dict(self) -> dict[str, Any]:
        return {"kind": "unary", "operator": self.operator, "operand": self.operand.to_dict()}


@dataclass(frozen=True, slots=True)
class Binary(Node):
    """Operacion binaria."""

    operator: str
    left: Node
    right: Node

    def to_dict(self) -> dict[str, Any]:
        return {
            "kind": "binary",
            "operator": self.operator,
            "left": self.left.to_dict(),
            "right": self.right.to_dict(),
        }


@dataclass(frozen=True, slots=True)
class ArrayLiteral(Node):
    """Literal de matriz `{1,2;3,4}`."""

    rows: tuple[tuple[Node, ...], ...] = ()

    def to_dict(self) -> dict[str, Any]:
        return {
            "kind": "array",
            "rows": [[c.to_dict() for c in row] for row in self.rows],
        }


@dataclass(frozen=True, slots=True)
class Unresolved(Node):
    """Fragmento que no pudo analizarse.

    Se conserva el texto original y el motivo. **Nunca** se sustituye por una
    expresion inventada: una formula que no se entiende se marca como tal.
    """

    raw: str
    reason: str

    def to_dict(self) -> dict[str, Any]:
        return {"kind": "unresolved", "raw": self.raw, "reason": self.reason}


@dataclass
class ParsedFormula:
    """Resultado de analizar una formula."""

    source: str
    root: Node | None
    error: str | None = None
    functions: set[str] = field(default_factory=set)
    references: list[Reference] = field(default_factory=list)
    names: set[str] = field(default_factory=set)
    structured: set[str] = field(default_factory=set)
    #: Referencias estructuradas completas, necesarias para resolver
    #: especificadores como `[#This Row]`.
    structured_refs: list[StructuredReference] = field(default_factory=list)

    @property
    def resolved(self) -> bool:
        """Indica si la formula se analizo por completo."""
        return self.error is None and self.root is not None

    def to_dict(self) -> dict[str, Any]:
        """Representacion serializable."""
        return {
            "ast_version": AST_VERSION,
            "source": self.source,
            "resolved": self.resolved,
            "error": self.error,
            "ast": self.root.to_dict() if self.root is not None else None,
            "functions": sorted(self.functions),
            "names": sorted(self.names),
            "structured_references": sorted(self.structured),
            "references": [r.raw for r in self.references],
        }
