"""Reconstruccion de texto a partir del AST.

Se usa para dos cosas: mostrar formulas en la documentacion y producir
**esqueletos** que permitan agrupar formulas que aplican el mismo algoritmo a
celdas distintas.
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
    Reference,
    StructuredReference,
    Text,
    Unary,
    Unresolved,
)


def render(node: Node, *, abstract_references: bool = False) -> str:
    """Devuelve el texto de una formula a partir de su AST.

    Con `abstract_references=True` las referencias se sustituyen por marcadores
    (`REF`, `TBL<nombre>`), de modo que dos celdas que aplican el mismo
    algoritmo producen la misma cadena. Los literales se conservan: `453.592`
    y `0.453592` son algoritmos distintos, no el mismo con otro dato.
    """
    match node:
        case Number(literal):
            return literal
        case Text(value):
            escaped = value.replace('"', '""')
            return f'"{escaped}"'
        case Boolean(value):
            return "TRUE" if value else "FALSE"
        case ErrorLiteral(value):
            return value
        case Reference() as ref:
            return "REF" if abstract_references else ref.raw
        case StructuredReference() as ref:
            return f"TBL<{ref.table}>" if abstract_references else ref.raw
        case Name(name):
            return name
        case FunctionCall() as call:
            args = ", ".join(
                "" if a is None else render(a, abstract_references=abstract_references)
                for a in call.arguments
            )
            return f"{call.name}({args})"
        case Unary() as unary:
            inner = render(unary.operand, abstract_references=abstract_references)
            if unary.operator in ("%", "#"):
                return f"{inner}{unary.operator}"
            return f"{unary.operator}{inner}"
        case Binary() as binary:
            left = render(binary.left, abstract_references=abstract_references)
            right = render(binary.right, abstract_references=abstract_references)
            return f"({left} {binary.operator} {right})"
        case ArrayLiteral() as array:
            rows = [
                ", ".join(render(c, abstract_references=abstract_references) for c in row)
                for row in array.rows
            ]
            return "{" + "; ".join(rows) + "}"
        case Unresolved() as item:
            return item.raw
    raise TypeError(f"nodo desconocido: {type(node).__name__}")


def skeleton(node: Node) -> str:
    """Esqueleto del algoritmo: misma forma, referencias abstraidas."""
    return render(node, abstract_references=True)
