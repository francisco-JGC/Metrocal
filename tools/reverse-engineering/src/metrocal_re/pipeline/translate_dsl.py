"""Traduccion de formulas de Excel al DSL del motor.

Version 2: ademas de las referencias escalares, traduce las construcciones
que concentraban el 97 % de los bloqueos de la fase 2:

- Referencias estructuradas `tbl[[#This Row],[Col]]`, `tbl[Col]` y los
  bloques de columnas `tbl[[ColA]:[ColB]]`, usando los **esquemas reales** de
  las tablas extraidos del libro original.
- Rangos `A1:A5`, mediante *bindings* declarados por el importador: un rango
  puede corresponder a una columna de bloque del motor, a una tabla
  materializada o, si todas sus celdas son escalares conocidos, expandirse
  como argumentos de una agregacion variadica.
- El contexto de fila: dentro de un bloque, una referencia de misma fila se
  traduce al nombre simple de la columna, y una referencia con fila absoluta
  (`$G$51`) a `elemento(bloque__columna, n)`.

Las reglas de siempre se mantienen: una funcion sin equivalente **no se
inventa**, y lo que no se puede traducir se declara con su motivo.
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
from metrocal_re.formula.translate import (
    CellReferenceError,
    column_letter,
    parse_cell,
)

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
    "COUNTIF": "contar_si",
    "SUMSQ": "suma_cuadrados",
    "CONCATENATE": "concatenar",
    "FIXED": "texto_fijo",
    "SEARCH": "buscar_texto",
    "CHOOSE": "elegir",
}

#: Funciones que **no** se portan, con el motivo. Ver la fase 1.
NOT_PORTED: dict[str, str] = {
    "NOW": "funcion volatil: el instante de emision se congela al certificar",
    "ROW": "depende de la posicion en la hoja; el motor usa indices explicitos",
    "SUBTOTAL": "su resultado depende de filas ocultas, concepto inexistente en el motor",
    "LOOKUP": "forma vectorial sin equivalente directo; revisar caso por caso",
    "SKEW": "sin equivalente en el catalogo actual",
    "KURT": "sin equivalente en el catalogo actual",
    "MOD": "sin equivalente en el catalogo actual",
    "LEN": "sin equivalente en el catalogo actual",
    "COUNTBLANK": "sin equivalente; el motor distingue ausente de cero de otro modo",
    "AND": "se expresa con el operador `and` del lenguaje",
    "OR": "se expresa con el operador `or` del lenguaje",
}

#: Agregaciones variadicas del motor que admiten expandir un rango en args.
EXPANDABLE_AGGREGATES = frozenset(
    {"SUM", "SUMSQ", "COUNT", "AVERAGE", "MIN", "MAX", "STDEV.S", "STDEV.P"}
)

#: Tamano maximo de un rango expandible como argumentos.
MAX_EXPANDED_CELLS = 32

_NON_WORD = re.compile(r"[^a-z0-9]+")


def technical_id(sheet: str, cell: str) -> str:
    """Identificador tecnico estable para una celda."""
    normalized = unicodedata.normalize("NFKD", sheet).encode("ascii", "ignore").decode()
    slug = _NON_WORD.sub("_", normalized.lower()).strip("_")
    return f"c_{slug}_{cell.replace('$', '').lower()}"


def sanitize_identifier(raw: str) -> str:
    """Nombre de columna o tabla valido como identificador del motor."""
    normalized = unicodedata.normalize("NFKD", raw).encode("ascii", "ignore").decode()
    slug = _NON_WORD.sub("_", normalized.lower()).strip("_")
    return slug or "col"


@dataclass(frozen=True)
class TableSchema:
    """Esquema real de una tabla de Excel, extraido del libro original."""

    name: str
    sheet: str
    columns: tuple[str, ...]

    def column_offset(self, column_name: str) -> int | None:
        """Indice base 1 de una columna por su nombre de Excel."""
        target = column_name.strip().lower()
        for offset, name in enumerate(self.columns, start=1):
            if name.strip().lower() == target:
                return offset
        return None


@dataclass(frozen=True)
class RowContext:
    """Contexto de fila: la formula pertenece a una columna de bloque."""

    #: Nombre del bloque en el motor.
    block: str
    #: Fila de la hoja en la que vive la formula ancla.
    current_row: int
    #: Primera fila del bloque en la hoja.
    first_row: int
    #: Ultima fila del bloque en la hoja.
    last_row: int
    #: Letra de columna de Excel -> nombre simple de la columna del bloque.
    columns_by_letter: dict[str, str] = field(default_factory=dict)
    #: Tabla de Excel asociada, para resolver `[#This Row]`.
    excel_table: str | None = None
    #: Nombre de columna de Excel (minusculas) -> nombre simple en el bloque.
    columns_by_name: dict[str, str] = field(default_factory=dict)

    def qualified(self, bare: str) -> str:
        """Nombre del array publicado por una columna del bloque."""
        return f"{self.block}__{bare}"


@dataclass
class TranslationContext:
    """Todo lo que el traductor necesita saber del entorno de la formula."""

    sheet: str
    #: Identificadores escalares resolubles (celdas en alcance, nombres...).
    known: set[str] = field(default_factory=set)
    #: Esquemas de las tablas de Excel, por nombre.
    tables: dict[str, TableSchema] = field(default_factory=dict)
    #: Tablas materializadas como tablas de referencia del motor:
    #: nombre de Excel -> nombre de la tabla en el motor.
    materialized: dict[str, str] = field(default_factory=dict)
    #: Rango normalizado por hoja -> expresion del motor (p. ej. una columna
    #: de bloque `repetibilidad__g`).
    range_bindings: dict[tuple[str, str], str] = field(default_factory=dict)
    #: Rango normalizado por hoja -> tabla del motor que lo materializa
    #: (para HLOOKUP/INDEX/MATCH sobre rangos estaticos).
    range_tables: dict[tuple[str, str], str] = field(default_factory=dict)
    #: Nombre definido de Excel -> identificador del motor.
    name_map: dict[str, str] = field(default_factory=dict)
    #: Nombre definido que apunta a un rango estatico -> tabla materializada.
    name_tables: dict[str, str] = field(default_factory=dict)
    #: Rango normalizado por hoja -> columnas calificadas de bloque, en el
    #: orden de las columnas del rango original. Permite traducir VLOOKUP
    #: sobre un rango *calculado* a `buscar_serie` sobre las series del
    #: bloque que lo materializa.
    block_lookup_bindings: dict[tuple[str, str], list[str]] = field(default_factory=dict)
    #: Contexto de fila activo, si la formula es una columna de bloque.
    row: RowContext | None = None


@dataclass
class Translation:
    """Resultado de traducir una formula."""

    expression: str | None = None
    dependencies: list[str] = field(default_factory=list)
    tables: list[str] = field(default_factory=list)
    blockers: list[str] = field(default_factory=list)

    @property
    def translated(self) -> bool:
        """Indica si la formula es ejecutable por el motor."""
        return self.expression is not None and not self.blockers


@dataclass(frozen=True)
class _Span:
    """Bloque de columnas de una tabla: solo valido dentro de una busqueda."""

    table: str
    engine_table: str
    first: int
    last: int


def _normalize_range(start: str, end: str | None) -> str:
    """Forma canonica de un rango sin marcadores de absoluto."""
    clean_start = start.replace("$", "").upper()
    if end is None:
        return clean_start
    return f"{clean_start}:{end.replace('$', '').upper()}"


def _range_cells(start: str, end: str) -> list[str] | None:
    """Celdas de un rango rectangular, o `None` si no es analizable."""
    try:
        first = parse_cell(start)
        last = parse_cell(end)
    except CellReferenceError:
        return None
    columns = range(min(first.column, last.column), max(first.column, last.column) + 1)
    rows = range(min(first.row, last.row), max(first.row, last.row) + 1)
    if len(columns) * len(rows) > MAX_EXPANDED_CELLS:
        return None
    return [f"{column_letter(c)}{r}" for c in columns for r in rows]


class _Translator:
    def __init__(self, ctx: TranslationContext) -> None:
        self.ctx = ctx
        self.dependencies: list[str] = []
        self.tables: list[str] = []
        self.blockers: list[str] = []

    # -- registro ------------------------------------------------------------

    def _depend(self, identifier: str) -> None:
        if identifier not in self.dependencies:
            self.dependencies.append(identifier)

    def _use_table(self, engine_name: str) -> None:
        if engine_name not in self.tables:
            self.tables.append(engine_name)

    def _block(self, reason: str) -> str:
        self.blockers.append(reason)
        return "0"

    # -- nodos ---------------------------------------------------------------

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
                return self._block(f"la formula contiene el error literal {value}")
            case Reference() as reference:
                return self.reference(reference)
            case StructuredReference() as structured:
                resolved = self.structured(structured)
                if isinstance(resolved, _Span):
                    return self._block(
                        f"el bloque de columnas `{structured.raw}` solo es valido "
                        "dentro de una busqueda"
                    )
                return resolved
            case Name(name):
                mapped = self.ctx.name_map.get(name, name)
                if mapped in self.ctx.known:
                    self._depend(mapped)
                    return mapped
                return self._block(f"nombre definido sin mapear: {name!r}")
            case FunctionCall() as call:
                return self.call(call)
            case Unary() as unary:
                inner = self.render(unary.operand)
                if unary.operator == "%":
                    return f"({inner} / 100)"
                if unary.operator == "#":
                    return self._block("referencia derramada `#` sin equivalente")
                return f"({unary.operator}{inner})"
            case Binary() as binary:
                left = self.render(binary.left)
                right = self.render(binary.right)
                if binary.operator == "&":
                    return f"concatenar({left}, {right})"
                # Operadores de comparacion de Excel -> operadores del DSL.
                operator = {"=": "==", "<>": "!="}.get(binary.operator, binary.operator)
                return f"({left} {operator} {right})"
            case ArrayLiteral():
                return self._block("literal de matriz sin equivalente en el DSL")
        return self._block(f"nodo no traducible: {type(node).__name__}")

    # -- referencias de celda y rango -----------------------------------------

    def reference(self, node: Reference) -> str:
        sheet = node.sheet or self.ctx.sheet

        if node.end is not None:
            return self.range_reference(node, sheet)

        row = self.ctx.row
        if row is not None and sheet == self.ctx.sheet:
            try:
                cell = parse_cell(node.start)
            except CellReferenceError:
                return self._block(f"referencia no analizable: {node.raw}")
            letter = column_letter(cell.column)
            bare = row.columns_by_letter.get(letter)
            if bare is not None and row.first_row <= cell.row <= row.last_row:
                if cell.row_absolute or cell.row != row.current_row:
                    # Fila fija dentro del bloque: el elemento n-esimo de la
                    # columna publicada. Es la traduccion de `$G$51`.
                    position = cell.row - row.first_row + 1
                    qualified = row.qualified(bare)
                    self._depend(qualified)
                    return f"elemento({qualified}, {position})"
                # Misma fila: el nombre simple de la columna.
                self._depend(bare)
                return bare

        identifier = technical_id(sheet, node.start.replace("$", ""))
        if identifier not in self.ctx.known:
            return self._block(f"referencia a una celda fuera del alcance: {node.raw}")
        self._depend(identifier)
        return identifier

    def range_reference(self, node: Reference, sheet: str) -> str:
        normalized = _normalize_range(node.start, node.end)
        binding = self.ctx.range_bindings.get((sheet, normalized))
        if binding is not None:
            self._depend(binding)
            return binding
        return self._block(
            f"rango `{node.raw}` sin binding: el motor necesita una serie "
            "declarada, no un rango de celdas"
        )

    def _expand_range_args(self, node: Reference, sheet: str) -> list[str] | None:
        """Expande un rango pequeno de escalares conocidos como argumentos."""
        if node.end is None:
            return None
        cells = _range_cells(node.start, node.end)
        if cells is None:
            return None
        identifiers = [technical_id(sheet, cell) for cell in cells]
        if not all(identifier in self.ctx.known for identifier in identifiers):
            return None
        for identifier in identifiers:
            self._depend(identifier)
        return identifiers

    # -- referencias estructuradas --------------------------------------------

    def structured(self, node: StructuredReference) -> str | _Span:
        schema = self.ctx.tables.get(node.table)
        if schema is None:
            return self._block(f"tabla desconocida: {node.table!r}")

        body = node.raw.partition("[")[2].rpartition("]")[0]
        specs = [s.strip() for s in re.findall(r"\[([^\[\]]*)\]", body)] or (
            [body.strip()] if body.strip() else []
        )
        lowered = [s.lower() for s in specs]
        columns = [s for s in specs if not s.lower().startswith("#")]

        engine_table = self.ctx.materialized.get(node.table)

        if "#this row" in lowered:
            row = self.ctx.row
            if row is None or row.excel_table != node.table:
                return self._block(
                    f"`{node.raw}`: [#This Row] requiere ejecutar la formula "
                    "dentro del bloque de esa tabla"
                )
            if len(columns) != 1:
                return self._block(f"`{node.raw}`: se esperaba una sola columna")
            bare = row.columns_by_name.get(columns[0].lower())
            if bare is None:
                return self._block(
                    f"`{node.raw}`: la columna {columns[0]!r} no esta modelada en el bloque"
                )
            self._depend(bare)
            return bare

        if engine_table is None:
            return self._block(
                f"la tabla `{node.table}` no esta materializada como tabla de referencia del motor"
            )

        if len(columns) == 1:
            offset = schema.column_offset(columns[0])
            if offset is None:
                return self._block(f"la columna {columns[0]!r} no existe en `{node.table}`")
            self._use_table(engine_table)
            return f'columna("{engine_table}", {offset})'

        if len(columns) == 2:
            first = schema.column_offset(columns[0])
            last = schema.column_offset(columns[1])
            if first is None or last is None:
                missing = columns[0] if first is None else columns[1]
                return self._block(f"la columna {missing!r} no existe en `{node.table}`")
            return _Span(node.table, engine_table, min(first, last), max(first, last))

        # `tbl[]`: la tabla completa.
        return _Span(node.table, engine_table, 1, len(schema.columns))

    # -- funciones -------------------------------------------------------------

    def call(self, node: FunctionCall) -> str:
        special = self.special_call(node)
        if special is not None:
            return special

        if node.name in NOT_PORTED:
            return self._block(f"`{node.name}` no se porta: {NOT_PORTED[node.name]}")
        target = FUNCTION_MAP.get(node.name)
        if target is None:
            return self._block(f"funcion `{node.name}` sin equivalente en el catalogo")

        rendered: list[str] = []
        for argument in node.arguments:
            if argument is None:
                # En Excel un argumento omitido con coma vale 0 (documentado).
                # Es el patron `IF(cond, valor, )` del libro original: se
                # conserva el comportamiento, no se inventa otro.
                if node.name == "IF":
                    rendered.append("0")
                    continue
                return self._block(f"`{node.name}` usa un argumento omitido")
            if (
                isinstance(argument, Reference)
                and argument.end is not None
                and node.name in EXPANDABLE_AGGREGATES
            ):
                sheet = argument.sheet or self.ctx.sheet
                normalized = _normalize_range(argument.start, argument.end)
                binding = self.ctx.range_bindings.get((sheet, normalized))
                if binding is not None:
                    self._depend(binding)
                    rendered.append(binding)
                    continue
                expanded = self._expand_range_args(argument, sheet)
                if expanded is not None:
                    rendered.extend(expanded)
                    continue
            rendered.append(self.render(argument))
        return f"{target}({', '.join(rendered)})"

    def special_call(self, node: FunctionCall) -> str | None:
        """Patrones con traduccion propia; `None` delega en el camino comun."""
        name = node.name
        args = node.arguments

        # IFERROR(VLOOKUP(clave, rango*numero, n, ...), alternativa):
        # la aritmetica sobre un rango con claves de texto produce error en
        # Excel y el IFERROR devuelve siempre la alternativa. Se traduce a la
        # alternativa, que es el valor real de la celda (rama muerta del
        # original, registrada en la procedencia del importador).
        if name == "IFERROR" and len(args) == 2:
            wrapped = args[0]
            if (
                isinstance(wrapped, FunctionCall)
                and wrapped.name == "VLOOKUP"
                and len(wrapped.arguments) >= 2
                and isinstance(wrapped.arguments[1], Binary)
                and any(
                    isinstance(side, Reference) and side.end is not None
                    for side in (wrapped.arguments[1].left, wrapped.arguments[1].right)
                )
            ):
                fallback = args[1]
                return self.render(fallback) if fallback is not None else '""'

        # VLOOKUP(clave, span/tabla, n, [exacta])
        if name == "VLOOKUP" and len(args) >= 3:
            target = args[1]
            span: _Span | None = None
            if isinstance(target, StructuredReference):
                resolved = self.structured(target)
                if isinstance(resolved, _Span):
                    span = resolved
                else:
                    return resolved  # ya es un bloqueo registrado
            if span is None and isinstance(target, Reference) and target.end is not None:
                sheet = target.sheet or self.ctx.sheet
                normalized = _normalize_range(target.start, target.end)
                offset = args[2]
                if not isinstance(offset, Number):
                    return self._block("VLOOKUP con indice de columna no literal")
                index = int(float(offset.literal))
                columns = self.ctx.block_lookup_bindings.get((sheet, normalized))
                if columns is not None:
                    # Tabla derivada: columnas calculadas de un bloque.
                    if not 1 <= index <= len(columns):
                        return self._block(
                            f"VLOOKUP pide la columna {index} de un bloque de {len(columns)}"
                        )
                    key = (
                        self.render(args[0])
                        if args[0] is not None
                        else self._block("falta la clave")
                    )
                    return f"buscar_serie({key}, {columns[0]}, {columns[index - 1]})"
                engine_table = self.ctx.range_tables.get((sheet, normalized))
                if engine_table is not None:
                    key = (
                        self.render(args[0])
                        if args[0] is not None
                        else self._block("falta la clave")
                    )
                    mode = self._lookup_mode(args[3] if len(args) > 3 else None)
                    self._use_table(engine_table)
                    return f'buscar_v({key}, "{engine_table}", {index}, {mode})'
            if span is None:
                return self._block(
                    "VLOOKUP sobre un rango sin materializar: use una tabla de referencia del motor"
                )
            key = self.render(args[0]) if args[0] is not None else self._block("falta la clave")
            offset = args[2]
            if not isinstance(offset, Number):
                return self._block("VLOOKUP con indice de columna no literal")
            result_column = span.first + int(float(offset.literal)) - 1
            mode = self._lookup_mode(args[3] if len(args) > 3 else None)
            self._use_table(span.engine_table)
            return f'buscar_v({key}, "{span.engine_table}", {result_column}, {mode}, {span.first})'

        # HLOOKUP(clave, rango, n, [exacta]) sobre un rango materializado
        # como tabla transpuesta.
        if name == "HLOOKUP" and len(args) >= 3:
            target = args[1]
            if isinstance(target, Reference) and target.end is not None:
                sheet = target.sheet or self.ctx.sheet
                normalized = _normalize_range(target.start, target.end)
                engine_table = self.ctx.range_tables.get((sheet, normalized))
                if engine_table is None:
                    return self._block(f"HLOOKUP sobre `{target.raw}` sin tabla materializada")
                key = self.render(args[0]) if args[0] is not None else self._block("falta la clave")
                offset = args[2]
                if not isinstance(offset, Number):
                    return self._block("HLOOKUP con indice de fila no literal")
                mode = self._lookup_mode(args[3] if len(args) > 3 else None)
                self._use_table(engine_table)
                return f'buscar_v({key}, "{engine_table}", {int(float(offset.literal))}, {mode})'
            return self._block("HLOOKUP sin rango literal")

        # INDEX(tabla/span, fila, columna)
        if name == "INDEX" and len(args) >= 3:
            target = args[0]
            engine_table = None
            base = 1
            if isinstance(target, Name):
                engine_table = self.ctx.name_tables.get(target.name)
                if engine_table is None:
                    return self._block(
                        f"INDEX sobre el nombre `{target.name}` sin tabla materializada"
                    )
            elif isinstance(target, StructuredReference):
                resolved = self.structured(target)
                if isinstance(resolved, _Span):
                    engine_table, base = resolved.engine_table, resolved.first
                else:
                    return resolved
            elif isinstance(target, Reference) and target.end is not None:
                sheet = target.sheet or self.ctx.sheet
                normalized = _normalize_range(target.start, target.end)
                engine_table = self.ctx.range_tables.get((sheet, normalized))
            if engine_table is None:
                return self._block("INDEX sobre un rango sin tabla materializada")
            row_arg = self.render(args[1]) if args[1] is not None else self._block("falta la fila")
            col_arg = args[2]
            self._use_table(engine_table)
            if isinstance(col_arg, Number):
                column = base + int(float(col_arg.literal)) - 1
                return f'indice("{engine_table}", {row_arg}, {column})'
            rendered_col = self.render(col_arg) if col_arg is not None else "1"
            if base == 1:
                return f'indice("{engine_table}", {row_arg}, {rendered_col})'
            return f'indice("{engine_table}", {row_arg}, ({rendered_col} + {base - 1}))'

        # MATCH(clave, columna, tipo)
        if name == "MATCH" and len(args) >= 2:
            target = args[1]
            # El tercer argumento de MATCH es 1 por omision en Excel:
            # busqueda aproximada sobre datos ascendentes.
            mode = "ascendente"
            literal: float | None = None
            if len(args) > 2:
                selector = args[2]
                if isinstance(selector, Number):
                    literal = float(selector.literal)
                elif (
                    isinstance(selector, Unary)
                    and selector.operator == "-"
                    and isinstance(selector.operand, Number)
                ):
                    # `-1` llega como menos unario sobre el literal 1.
                    literal = -float(selector.operand.literal)
            if literal is not None:
                mode = {1.0: "ascendente", 0.0: "exacta", -1.0: "descendente"}.get(
                    literal, "exacta"
                )
            if isinstance(target, Name):
                engine_table = self.ctx.name_tables.get(target.name)
                if engine_table is None:
                    return self._block(
                        f"MATCH sobre el nombre `{target.name}` sin tabla materializada"
                    )
                key = self.render(args[0]) if args[0] is not None else self._block("falta la clave")
                self._use_table(engine_table)
                return f'coincidir({key}, "{engine_table}", 1, "{mode}")'
            if isinstance(target, StructuredReference):
                resolved = self.structured(target)
                if isinstance(resolved, _Span):
                    return self._block("MATCH sobre un bloque de columnas")
                if resolved.startswith("columna("):
                    inner = resolved[len("columna(") : -1]
                    table_part, _, column_part = inner.partition(", ")
                    key = (
                        self.render(args[0])
                        if args[0] is not None
                        else self._block("falta la clave")
                    )
                    return f'coincidir({key}, {table_part}, {column_part}, "{mode}")'
                return resolved
            if isinstance(target, Reference) and target.end is not None:
                sheet = target.sheet or self.ctx.sheet
                normalized = _normalize_range(target.start, target.end)
                engine_table = self.ctx.range_tables.get((sheet, normalized))
                if engine_table is not None:
                    key = (
                        self.render(args[0])
                        if args[0] is not None
                        else self._block("falta la clave")
                    )
                    self._use_table(engine_table)
                    return f'coincidir({key}, "{engine_table}", 1, "{mode}")'
            return self._block("MATCH sin columna materializada")

        # FUNC(IF(rango<>0, rango)) -> FUNC(excluir(serie, 0)): el patron de
        # Excel para excluir ceros de una agregacion.
        if name in EXPANDABLE_AGGREGATES and len(args) == 1:
            argument = args[0]
            if (
                isinstance(argument, FunctionCall)
                and argument.name == "IF"
                and len(argument.arguments) == 2
            ):
                condition, series = argument.arguments[0], argument.arguments[1]
                if (
                    isinstance(condition, Binary)
                    and condition.operator == "<>"
                    and isinstance(condition.right, Number)
                    and isinstance(series, Reference)
                    and isinstance(condition.left, Reference)
                    and condition.left.raw == series.raw
                ):
                    serie = self.render(series)
                    excluded = condition.right.literal
                    mapped = FUNCTION_MAP[name]
                    return f"{mapped}(excluir({serie}, {excluded}))"

        # COUNTIF(rango, "<>0") -> cuenta(excluir(serie, 0)).
        if name == "COUNTIF" and len(args) == 2:
            criterion = args[1]
            if isinstance(criterion, Text):
                stripped = criterion.value.strip()
                match = re.fullmatch(r"<>\s*(-?\d+(?:\.\d+)?)", stripped)
                if match and args[0] is not None:
                    serie = self.render(args[0])
                    return f"cuenta(excluir({serie}, {match.group(1)}))"
                if stripped.startswith(("<", ">", "=", "!")):
                    return self._block(
                        f"COUNTIF con criterio de texto `{stripped}`: exprese la "
                        "condicion con operadores del lenguaje"
                    )

        return None

    def _lookup_mode(self, argument: Node | None) -> str:
        """Cuarto argumento de VLOOKUP/HLOOKUP: FALSE = exacta."""
        if argument is None:
            return '"ascendente"'
        if isinstance(argument, Boolean):
            return '"exacta"' if not argument.value else '"ascendente"'
        if isinstance(argument, Number):
            return '"exacta"' if float(argument.literal) == 0.0 else '"ascendente"'
        self.blockers.append("modo de busqueda no literal en VLOOKUP/HLOOKUP")
        return '"exacta"'


def translate_with_context(formula: str, ctx: TranslationContext) -> Translation:
    """Traduce una formula con todo el contexto disponible."""
    parsed = parse(formula)
    if not parsed.resolved or parsed.root is None:
        return Translation(blockers=[f"la formula no se analiza: {parsed.error}"])

    translator = _Translator(ctx)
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


def translate_formula(formula: str, sheet: str, known: set[str]) -> Translation:
    """Interfaz simple, compatible con la version 1 del traductor."""
    return translate_with_context(formula, TranslationContext(sheet=sheet, known=known))
