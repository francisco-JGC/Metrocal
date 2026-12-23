"""Importador integral del metodo NI-MCIT-B-01.

Construye una configuracion **ejecutable** del motor con los subprocesos del
metodo piloto: composicion de masas por punto de calibracion, condiciones
ambientales y densidad del aire, correcciones por empuje y conveccion,
linealidad, repetibilidad, excentricidad, presupuesto de incertidumbre por
punto, grados de libertad, factor de cobertura, incertidumbre expandida,
resultados por fila y reglas de CMC.

Cada formula procede **literalmente** del libro original (via el artefacto de
formulas expandidas) y se traduce con el traductor v2. Donde el modelo de la
plataforma sustituye un artificio de Excel (la lista de codigos DISTINTOS
construida con `LOOKUP(2,1/...)`, o la seleccion por posicion de fila), la
equivalencia queda registrada en la procedencia y el resultado matematico es
identico. No se inventa ninguna regla.

Toda la configuracion nace con `pending_approval = true`: ninguna regla del
metodo ha sido aprobada por el responsable metrologico.
"""

from __future__ import annotations

import json
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

from metrocal_re.formula.translate import column_index, column_letter, parse_cell
from metrocal_re.ooxml.xlsx import extract
from metrocal_re.pipeline.materialize import (
    discover_named_ranges,
    discover_static_ranges,
)
from metrocal_re.pipeline.semantics import describe
from metrocal_re.pipeline.translate_dsl import (
    RowContext,
    TableSchema,
    TranslationContext,
    sanitize_identifier,
    technical_id,
    translate_with_context,
)

#: Hojas del libro original.
SHEET_CAL = "Calibración"
SHEET_KU = "kU(E)"
SHEET_CMC = "CMC"
SHEET_GEN = "General"

#: Puntos de calibracion que soporta el metodo (grupos de columnas de
#: `tblCompPuntosCal`). La cantidad usada en una calibracion es dinamica:
#: los bloques admiten cero filas.
POINTS = 10
#: Columnas del motor para cada grupo de 7 columnas de un punto.
COMPOSITION_COLUMNS = ("codigo", "mn", "mc", "u_dmc", "u_dmd", "u_dmb", "u_dmconv")
#: Area de datos de `tblCompPuntosCal` (ref M4:CD54: encabezado en la fila 4).
COMP_FIRST_COLUMN = "M"
COMP_ANCHOR_ROW = 5
COMP_LAST_ROW = 54

#: Bloque de empuje por patron: `kU(E)'!AB7:AK56` del original.
BUOYANCY_COLUMNS = (
    "codigo",
    "mn_kg",
    "mpe_kg",
    "u_mpe",
    "rho",
    "u_rho",
    "correccion",
    "factor_u",
    "producto_u",
    "u_dmb_kg",
)
BUOYANCY_LETTERS = ("AB", "AC", "AD", "AE", "AF", "AG", "AH", "AI", "AJ", "AK")
BUOYANCY_ANCHOR_ROW = 7
BUOYANCY_LAST_ROW = 56

#: Columnas de presupuesto por punto en kU(E) (punto 1 -> H, punto 10 -> Q).
BUDGET_LETTERS = ("H", "I", "J", "K", "L", "M", "N", "O", "P", "Q")

#: Filas de resultados por fila de linealidad en kU(E) (T..Y, filas 21-31) y
#: de CMC (J/L/M, filas 16-26); la primera fila es el punto cero.
RESULT_ROWS = range(21, 32)
CMC_ROWS = range(16, 27)


@dataclass(frozen=True)
class BlockSpec:
    """Especificacion de un bloque: filas de la hoja y columnas modeladas."""

    name: str
    sheet: str
    first_row: int
    last_row: int
    #: Letra de Excel -> (nombre de columna, papel, celda ancla de la formula).
    columns: dict[str, tuple[str, str, str | None]]
    description: str
    #: Tabla de Excel cuyos `[#This Row]` resuelven dentro del bloque.
    excel_table: str | None = None
    #: Nombre de columna de la tabla de Excel (minusculas) -> columna del bloque.
    columns_by_name: dict[str, str] = field(default_factory=dict)
    #: Formulas generadas (no traducidas): columna -> (formula, procedencia).
    generated: dict[str, tuple[str, str]] = field(default_factory=dict)


def _linearity_masa_conv_formula() -> str:
    """Masa convencional por fila de linealidad.

    Equivalencia mecanica de `Calibración!C23:C33`: la fila 1 es el punto
    cero (C23 = 0 literal) y cada fila siguiente usa su `punto_n` con la
    misma conversion de unidades del original. `elegir(fila_actual - 1, ...)`
    sustituye la copia manual de once formulas; la matematica es identica.
    """
    puntos = ", ".join(f"punto{n}" for n in range(1, POINTS + 1))
    pick = f"elegir((fila_actual - 1), {puntos})"
    return (
        'si((fila_actual == 1), 0, si((UnidadEscala == "g"), '
        f'{pick}, si((UnidadEscala == "kg"), ({pick} / 1000), ({pick} / 453.592))))'
    )


def _base_blocks() -> list[BlockSpec]:
    """Bloques de captura de la hoja Calibración."""
    return [
        BlockSpec(
            name="linealidad",
            sheet=SHEET_CAL,
            first_row=23,
            last_row=33,
            columns={
                "C": ("masa_conv", "intermediate", None),
                "D": ("indicacion", "input", None),
                "E": ("sin_carga", "input", None),
                "F": ("indicacion_corr", "intermediate", "F23"),
                "G": ("error_ind", "result", "G23"),
            },
            generated={
                "masa_conv": (
                    _linearity_masa_conv_formula(),
                    "Calibración!C23 (0 literal) y C24:C33 "
                    "(IF(UnidadEscala=...,punto_n,...)); seleccion por "
                    "posicion de fila, matematica identica",
                )
            },
            description=(
                "Puntos de linealidad (filas 23-33 del original). La masa "
                "convencional se calcula desde la composicion de masas del "
                "punto; la fila 1 es el punto cero."
            ),
        ),
        BlockSpec(
            name="repetibilidad",
            sheet=SHEET_CAL,
            first_row=40,
            last_row=44,
            columns={
                "E": ("indicacion", "input", None),
                "F": ("sin_carga", "input", None),
                "G": ("diferencia", "intermediate", "G40"),
            },
            description="Cinco mediciones de repetibilidad (filas 40-44).",
        ),
        BlockSpec(
            name="excentricidad",
            sheet=SHEET_CAL,
            first_row=51,
            last_row=55,
            columns={
                "E": ("indicacion", "input", None),
                "F": ("sin_carga", "input", None),
                "G": ("diferencia", "intermediate", "G51"),
                "H": ("desviacion", "intermediate", "H51"),
            },
            description="Centro y cuatro posiciones de excentricidad (filas 51-55).",
        ),
    ]


def _composition_blocks(comp_schema_columns: list[str]) -> list[BlockSpec]:
    """Un bloque por punto de calibracion, derivado de `tblCompPuntosCal`.

    Cada punto ocupa 7 columnas contiguas de la tabla original; el importador
    genera los diez bloques desde la misma especificacion: cada columna se
    traduce desde su celda ancla real, sin duplicar formulas a mano.
    """
    blocks: list[BlockSpec] = []
    base = column_index(COMP_FIRST_COLUMN)
    for n in range(1, POINTS + 1):
        letters = [column_letter(base + (n - 1) * 7 + i) for i in range(7)]
        excel_names = comp_schema_columns[(n - 1) * 7 : n * 7]
        columns: dict[str, tuple[str, str, str | None]] = {}
        for letter, engine_name in zip(letters, COMPOSITION_COLUMNS, strict=True):
            if engine_name == "codigo":
                columns[letter] = (engine_name, "input", None)
            else:
                columns[letter] = (engine_name, "intermediate", f"{letter}{COMP_ANCHOR_ROW}")
        blocks.append(
            BlockSpec(
                name=f"comp_punto_{n}",
                sheet=SHEET_CAL,
                first_row=COMP_ANCHOR_ROW,
                last_row=COMP_LAST_ROW,
                columns=columns,
                excel_table="tblCompPuntosCal",
                columns_by_name={
                    excel.lower(): engine
                    for excel, engine in zip(excel_names, COMPOSITION_COLUMNS, strict=True)
                },
                description=(
                    f"Composicion de masas del punto {n}: cada fila es un "
                    "patron seleccionado por su codigo; el resto de columnas "
                    "se calcula desde el catalogo de patrones."
                ),
            )
        )
    return blocks


def _buoyancy_block() -> BlockSpec:
    """Bloque de empuje por patron (`kU(E)'!AB7:AK56` del original).

    La columna de codigos del original se alimenta del area auxiliar
    `Calibración!CS` (lista de codigos DISTINTOS construida con
    `LOOKUP(2,1/(COUNTIF(...)=0),...)` por carecer Excel de DISTINCT). En la
    plataforma esa lista es una entrada: los codigos de los patrones usados.
    La matematica por patron es identica.
    """
    columns: dict[str, tuple[str, str, str | None]] = {}
    for letter, engine_name in zip(BUOYANCY_LETTERS, BUOYANCY_COLUMNS, strict=True):
        if engine_name == "codigo":
            columns[letter] = (engine_name, "input", None)
        else:
            columns[letter] = (engine_name, "intermediate", f"{letter}{BUOYANCY_ANCHOR_ROW}")
    return BlockSpec(
        name="empuje",
        sheet=SHEET_KU,
        first_row=BUOYANCY_ANCHOR_ROW,
        last_row=BUOYANCY_LAST_ROW,
        columns=columns,
        description=(
            "Correccion por empuje del aire por patron: masa nominal, mpe, "
            "densidades y contribucion u(δmB), con la densidad del aire de "
            "las condiciones ambientales."
        ),
    )


def _chain_scalars() -> list[tuple[str, str, str, str, str | None]]:
    """Escalares traducidos celda a celda: (hoja, celda, nombre, papel, unidad)."""
    cells: list[tuple[str, str, str, str, str | None]] = []

    # Promedios de condiciones ambientales (General).
    for cell, name in (
        ("I8", "c_general_i8"),
        ("I13", "c_general_i13"),
        ("I18", "c_general_i18"),
    ):
        cells.append((SHEET_GEN, cell, name, "intermediate", None))

    # Equipo ambiental y sus exactitudes de certificado (BD Patron!C6:L10):
    # son los semirrangos (±) que el certificado imprime junto a T y HR.
    cells.append((SHEET_GEN, "I5", "c_general_i5", "intermediate", None))
    # Sin unidad de motor: el catalogo del motor no declara °C/%; la unidad
    # comprensible la aporta la capa semantica, como en el resto del ambiente.
    cells.append((SHEET_GEN, "I9", "c_general_i9", "intermediate", None))
    cells.append((SHEET_GEN, "I14", "c_general_i14", "intermediate", None))

    # Resolucion del instrumento y alias del presupuesto.
    cells.append((SHEET_KU, "E4", "c_ku_e_e4", "intermediate", None))
    cells.append((SHEET_KU, "E5", "c_ku_e_e5", "intermediate", None))

    # Densidad del aire y sus incertidumbres (kU(E)!X5:X12).
    for row in range(5, 13):
        cells.append((SHEET_KU, f"X{row}", f"c_ku_e_x{row}", "intermediate", None))

    # Seleccion del punto de repetibilidad/excentricidad y cadena u_rep/u_ecc.
    cells.append((SHEET_CAL, "C39", "c_calibracion_c39", "intermediate", None))
    cells.append((SHEET_CAL, "C50", "c_calibracion_c50", "intermediate", None))
    cells.append((SHEET_CAL, "G45", "u_rep", "result", None))
    cells.append((SHEET_CAL, "C52", "c_calibracion_c52", "intermediate", None))
    cells.append((SHEET_CAL, "C53", "c_calibracion_c53", "intermediate", None))
    cells.append((SHEET_CAL, "C54", "u_ecc", "result", None))

    # Compartidos del presupuesto.
    for cell in ("G38", "G39", "G40"):
        cells.append((SHEET_KU, cell, f"c_ku_e_{cell.lower()}", "intermediate", None))

    # Presupuesto por punto: contribuciones (filas 12-19), u combinada (20),
    # potencias (G41..G50), varianza de repetibilidad ({col}42), grados de
    # libertad (G51..G60) y factor de cobertura (H51..H60).
    for index, letter in enumerate(BUDGET_LETTERS, start=1):
        low = letter.lower()
        for row in range(12, 20):
            cells.append((SHEET_KU, f"{letter}{row}", f"c_ku_e_{low}{row}", "intermediate", "kg"))
        cells.append((SHEET_KU, f"{letter}20", f"c_ku_e_{low}20", "result", "kg"))
        cells.append((SHEET_KU, f"G{40 + index}", f"c_ku_e_g{40 + index}", "intermediate", None))
        cells.append((SHEET_KU, f"{letter}42", f"c_ku_e_{low}42_var", "intermediate", None))
        cells.append((SHEET_KU, f"G{50 + index}", f"c_ku_e_g{50 + index}", "intermediate", None))
        cells.append((SHEET_KU, f"H{50 + index}", f"c_ku_e_h{50 + index}_k", "result", None))

    # Resultados por fila de linealidad (T..Y, filas 21-31).
    for row in RESULT_ROWS:
        for letter, role in (
            ("T", "intermediate"),
            ("U", "intermediate"),
            ("V", "result"),
            ("W", "result"),
            ("X", "result"),
            ("Y", "result"),
        ):
            cells.append((SHEET_KU, f"{letter}{row}", f"c_ku_e_{letter.lower()}{row}", role, None))

    # Segunda tabla de resultados (filas 36-46): la conversion lb/kg que usan
    # los perfiles de certificado ±ONA_lb&kg y +ONA_kg&lb. `W34` selecciona la
    # unidad de la segunda tabla.
    for row in range(36, 47):
        for letter in "TUVWXY":
            cells.append(
                (SHEET_KU, f"{letter}{row}", f"c_ku_e_{letter.lower()}{row}", "intermediate", None)
            )

    # CMC por fila (J: masa en g, L: curva polinomica, M: CMC escalonada).
    for row in CMC_ROWS:
        cells.append((SHEET_CMC, f"J{row}", f"c_cmc_j{row}", "intermediate", None))
        cells.append((SHEET_CMC, f"L{row}", f"c_cmc_l{row}", "result", None))
        cells.append((SHEET_CMC, f"M{row}", f"c_cmc_m{row}", "result", None))

    return cells


#: Entradas legitimas del metodo: (nombre, tipo, descripcion, hoja, celda).
CHAIN_INPUTS: tuple[tuple[str, str, str, str, str], ...] = (
    (
        "UnidadEscala",
        "text",
        "Unidad de la escala del instrumento (g, kg o lb).",
        SHEET_CAL,
        "C15",
    ),
    ("UnidadPatron", "text", "Unidad de los patrones (g, kg o lb).", SHEET_CAL, "C40"),
    (
        "c_calibracion_c16",
        "number",
        "Resolucion d del instrumento bajo calibracion.",
        SHEET_CAL,
        "C16",
    ),
    (
        "c_ku_e_e6",
        "number",
        "Diferencia de temperatura para conveccion (0 desactiva la correccion).",
        SHEET_KU,
        "E6",
    ),
    ("PuntoRep", "number", "Numero del punto usado en repetibilidad (1-10).", SHEET_CAL, "C37"),
    ("PuntoEcc", "number", "Numero del punto usado en excentricidad (1-10).", SHEET_CAL, "C48"),
    (
        "c_general_i4",
        "text",
        "Codigo del equipo de medicion ambiental (termohigrometro del catalogo).",
        SHEET_GEN,
        "I4",
    ),
    ("c_general_i6", "number", "Temperatura ambiental inicial, °C.", SHEET_GEN, "I6"),
    ("c_general_i7", "number", "Temperatura ambiental final, °C.", SHEET_GEN, "I7"),
    ("c_general_i11", "number", "Humedad relativa inicial, %.", SHEET_GEN, "I11"),
    ("c_general_i12", "number", "Humedad relativa final, %.", SHEET_GEN, "I12"),
    ("c_general_i16", "number", "Presion barometrica inicial, hPa.", SHEET_GEN, "I16"),
    (
        "c_ku_e_w34",
        "text",
        "Unidad de la segunda tabla de resultados (g o kg), para los perfiles lb&kg.",
        SHEET_KU,
        "W34",
    ),
    ("c_general_i17", "number", "Presion barometrica final, hPa.", SHEET_GEN, "I17"),
)


@dataclass
class ImportResult:
    """Configuracion lista para cargar en la plataforma."""

    blocks: list[dict[str, Any]] = field(default_factory=list)
    variables: list[dict[str, Any]] = field(default_factory=list)
    reference_tables: list[dict[str, Any]] = field(default_factory=list)
    #: Celdas de la cadena que no pudieron traducirse, con su motivo.
    blocked: list[dict[str, Any]] = field(default_factory=list)
    #: Discrepancias y equivalencias de modelado registradas.
    notes: list[str] = field(default_factory=list)

    def to_dict(self) -> dict[str, Any]:
        """Documento serializable."""
        return {
            "schema": "metrocal/method-import/3",
            "statement": (
                "Metodo NI-MCIT-B-01 derivado de ingenieria inversa. Todas "
                "las reglas estan pendientes de aprobacion: los resultados "
                "son provisionales y no sustentan certificados oficiales."
            ),
            "counts": {
                "blocks": len(self.blocks),
                "variables": len(self.variables),
                "reference_tables": len(self.reference_tables),
                "blocked": len(self.blocked),
            },
            "notes": self.notes,
            "blocks": self.blocks,
            "variables": self.variables,
            "reference_tables": self.reference_tables,
            "blocked": self.blocked,
        }


def _block_bindings(blocks: list[BlockSpec]) -> dict[tuple[str, str], str]:
    """Celda del original -> expresion `elemento(...)` de su columna de bloque."""
    bindings: dict[tuple[str, str], str] = {}
    for spec in blocks:
        for letter, (column, _, _) in spec.columns.items():
            for row in range(spec.first_row, spec.last_row + 1):
                position = row - spec.first_row + 1
                bindings[(spec.sheet, f"{letter}{row}")] = (
                    f"elemento({spec.name}__{column}, {position})"
                )
    return bindings


def _materialize_catalog(workbook: Any, result: ImportResult) -> str:
    """Materializa el catalogo de patrones (`tblBD_PatronMasa`) con sus valores.

    Las columnas que en el original son formulas (deriva, limites) se
    materializan con su valor cacheado: son datos del catalogo de patrones,
    editables desde la plataforma, y quedan marcadas en la procedencia.
    """
    table = next(t for t in workbook.tables if t.name == "tblBD_PatronMasa")
    start, _, end = table.ref.partition(":")
    first = parse_cell(start)
    last = parse_cell(end)
    values = {(v.sheet, v.cell): v.value for v in workbook.values}
    # Las columnas calculadas del catalogo (deriva, limites, mc) llevan su
    # valor cacheado del libro: son datos del catalogo, marcados en la
    # procedencia de la tabla.
    for cached in workbook.cached_results:
        if cached.value is not None:
            values.setdefault((cached.sheet, cached.cell), cached.value)

    def plain(value: Any) -> Any:
        """Las fechas del catalogo se materializan como texto ISO."""
        return value.isoformat() if hasattr(value, "isoformat") else value

    rows: list[list[Any]] = []
    for row in range(first.row + 1, last.row + 1):
        cells = [
            plain(values.get((table.sheet, f"{column_letter(c)}{row}")))
            for c in range(first.column, last.column + 1)
        ]
        if all(cell is None for cell in cells):
            continue
        rows.append(cells)
    engine_name = sanitize_identifier(table.name)
    result.reference_tables.append(
        {
            "name": engine_name,
            "table_version": "importada-1",
            "columns": [{"name": f"c{i}"} for i in range(1, len(table.columns) + 1)],
            "rows": rows,
            "provenance": (
                f"{table.sheet}!{table.ref}: catalogo de patrones de masa. Las "
                "columnas calculadas del original (deriva, limites) se "
                "materializan con su valor cacheado y se recalculan al editar "
                "el catalogo desde la plataforma."
            ),
        }
    )
    return engine_name


def build(sources: Path) -> ImportResult:
    """Construye la configuracion integral desde los artefactos reales."""
    expanded = json.loads(
        (sources.parent.parent / "outputs/NI-MCIT-B-01/expanded-formulas.json").read_text()
    )
    inventory = json.loads((sources / "inventario_ooxml.json").read_text())
    workbook = extract(sources / "ni_mcit_b_01.xlsx", inventory["sha256"])

    by_cell = {(f["sheet"], f["cell"]): f["expanded"] for f in expanded["formulas"]}
    literals = {(v.sheet, v.cell): v.value for v in workbook.values}

    result = ImportResult()
    result.notes.extend(
        [
            "Equivalencia de modelado: la lista de codigos DISTINTOS "
            "(Calibración!CS/CV/CW, LOOKUP(2,1/...)) se sustituye por la "
            "columna de codigos del bloque `empuje`; la matematica por patron "
            "es identica.",
            "Equivalencia de modelado: la masa convencional por fila de "
            "linealidad (C23:C33) se expresa con `elegir(fila_actual - 1, "
            "punto1..punto10)`; mismos valores, sin once copias de formula.",
            "Discrepancia registrada (requiere decision metrologica): en el "
            "original, X23:X30 de kU(E) multiplican la u combinada del punto "
            "n por el factor k de la fila ANTERIOR (W22:W29), mientras que "
            "X21, X22 y X31 usan la de su propia fila. Se implementa "
            "fielmente tal cual esta en el libro.",
            "Semantica de Excel conservada: los coeficientes vacios de la "
            "curva CMC (O6:Q8) participan en la aritmetica como 0, que es "
            "como Excel trata una celda vacia en una suma de productos.",
            "Discrepancia registrada (requiere decision metrologica): la "
            "rama alternativa de u(δmB) difiere entre puntos: en los puntos "
            '1-3 esta rota (VLOOKUP sobre rango*1000, siempre error -> "") '
            "y en los puntos 4-10 es VLOOKUP(...)*1000. Se implementa cada "
            "punto tal cual esta en el libro.",
            "Rama muerta conservada: con switch distinto de 'Sí', el original "
            "hace VLOOKUP sobre un rango multiplicado por 1000 (texto por "
            'numero), que en Excel produce error y el IFERROR vuelve ""; la '
            "traduccion reproduce ese mismo resultado.",
        ]
    )

    comp_schema = next(t for t in workbook.tables if t.name == "tblCompPuntosCal")
    blocks = _base_blocks() + _composition_blocks(list(comp_schema.columns)) + [_buoyancy_block()]
    chain_scalars = _chain_scalars()

    # --- identificadores conocidos ----------------------------------------
    known: set[str] = {name for name, *_ in CHAIN_INPUTS}
    known |= {name for _, _, name, _, _ in chain_scalars}

    # Sumas por punto (generadas): los nombres definidos del libro.
    sums: list[tuple[str, str, str, str]] = []
    base = column_index(COMP_FIRST_COLUMN)
    for n in range(1, POINTS + 1):
        group = [column_letter(base + (n - 1) * 7 + i) for i in range(7)]
        for engine_col, name, origin_letter in (
            ("mc", f"punto{n}", group[2]),
            ("u_dmc", f"sigma_c{n}", group[3]),
            ("u_dmd", f"sigma_D{n}", group[4]),
            ("u_dmb", f"sigma_b{n}", group[5]),
            ("u_dmconv", f"sigma_conv{n}", group[6]),
        ):
            sums.append(
                (
                    name,
                    f"suma(comp_punto_{n}__{engine_col})",
                    f"{SHEET_CAL}!{origin_letter}3",
                    f"SUM(tblCompPuntosCal[columna {engine_col} del punto {n}])",
                )
            )
            known.add(name)

    name_map: dict[str, str] = {
        "u_rep": "u_rep",
        "u_ecc": "u_ecc",
        "UnidadPatron": "UnidadPatron",
        "UnidadEscala": "UnidadEscala",
        "PuntoRep": "PuntoRep",
        "PuntoEcc": "PuntoEcc",
        "switch": "switch",
        "CertPres": "c_general_i18",
        "CertHR": "c_general_i13",
        "CertTempC": "c_general_i8",
    }
    for n in range(1, POINTS + 1):
        for prefix in ("punto", "sigma_c", "sigma_D", "sigma_b", "sigma_conv"):
            name_map[f"{prefix}{n}"] = f"{prefix}{n}"
    known.add("switch")

    block_bindings = _block_bindings(blocks)
    block_cell_ids = {
        technical_id(sheet, cell): binding for (sheet, cell), binding in block_bindings.items()
    }
    known |= set(block_cell_ids)

    # --- constantes ---------------------------------------------------------
    constants: list[tuple[str, Any, str, str, str]] = [
        ("switch", literals.get((SHEET_KU, "A11")), "text", SHEET_KU, "A11"),
        ("c_ku_e_x3", literals.get((SHEET_KU, "X3")), "number", SHEET_KU, "X3"),
        ("c_ku_e_x4", literals.get((SHEET_KU, "X4")), "number", SHEET_KU, "X4"),
        # ± de presion del certificado: constante escrita en el libro (hPa).
        ("c_general_i19", literals.get((SHEET_GEN, "I19")), "number", SHEET_GEN, "I19"),
    ]
    for cell in ("J6", "J7", "K6", "K7", "K8"):
        constants.append(
            (
                technical_id(SHEET_CMC, cell),
                literals.get((SHEET_CMC, cell)),
                "number",
                SHEET_CMC,
                cell,
            )
        )
    # Coeficientes de la curva CMC: una celda vacia participa como 0 en la
    # aritmetica de Excel; se conserva esa semantica y queda anotada.
    for row in (6, 7, 8):
        for col in ("M", "N", "O", "P", "Q"):
            cell = f"{col}{row}"
            value = literals.get((SHEET_CMC, cell))
            constants.append(
                (
                    technical_id(SHEET_CMC, cell),
                    0 if value is None else value,
                    "number",
                    SHEET_CMC,
                    cell,
                )
            )
    known |= {name for name, *_ in constants}

    # --- tablas materializadas ------------------------------------------------
    catalog_name = _materialize_catalog(workbook, result)

    chain_cells = {(s, c) for s, c, *_ in chain_scalars}
    anchor_cells = {
        (spec.sheet, anchor)
        for spec in blocks
        for _, (_, _, anchor) in spec.columns.items()
        if anchor is not None
    }
    relevant = [
        f for f in expanded["formulas"] if (f["sheet"], f["cell"]) in (chain_cells | anchor_cells)
    ]
    static_ranges = discover_static_ranges(relevant, workbook)
    named_ranges = discover_named_ranges(
        inventory.get("defined_names", []), workbook, expanded["formulas"]
    )
    range_tables = {k: m.engine_name for k, m in static_ranges.items()}
    name_tables = {n: m.engine_name for n, m in named_ranges.items()}

    emitted = {catalog_name}
    for materialized in list(static_ranges.values()) + list(named_ranges.values()):
        if materialized.engine_name in emitted:
            continue
        emitted.add(materialized.engine_name)
        result.reference_tables.append(
            {
                "name": materialized.engine_name,
                "table_version": "importada-1",
                "columns": [{"name": c} for c in materialized.columns],
                "rows": materialized.rows,
                "provenance": (
                    f"{materialized.sheet}!{materialized.ref} del libro original"
                    + (" (transpuesto)" if materialized.transposed else "")
                    + (
                        " (fila de etiquetas descartada)"
                        if getattr(materialized, "label_row_dropped", False)
                        else ""
                    )
                ),
            }
        )

    # --- contexto comun del traductor -----------------------------------------
    schemas = {
        t.name: TableSchema(name=t.name, sheet=t.sheet, columns=tuple(t.columns))
        for t in workbook.tables
    }
    materialized_tables = {"tblBD_PatronMasa": catalog_name}
    range_bindings: dict[tuple[str, str], str] = {
        (SHEET_CAL, "G40:G44"): "repetibilidad__diferencia",
        (SHEET_CAL, "E40:E44"): "repetibilidad__indicacion",
        (SHEET_CAL, "H51:H55"): "excentricidad__desviacion",
        (SHEET_CAL, "F23:F33"): "linealidad__indicacion_corr",
        (SHEET_CAL, "G23:G33"): "linealidad__error_ind",
    }
    block_lookup_bindings = {
        (SHEET_KU, "AB7:AK56"): [f"empuje__{c}" for c in BUOYANCY_COLUMNS],
    }

    def context(sheet: str, row: RowContext | None = None) -> TranslationContext:
        return TranslationContext(
            sheet=sheet,
            known=set(known),
            tables=schemas,
            materialized=materialized_tables,
            name_map=name_map,
            range_bindings=range_bindings,
            range_tables=range_tables,
            name_tables=name_tables,
            block_lookup_bindings=block_lookup_bindings,
            row=row,
        )

    rename = {technical_id(s, c): name for s, c, name, _, _ in chain_scalars}
    # Las referencias entre celdas de la cadena resuelven primero a su id
    # tecnico; el reescrito posterior las lleva a su nombre final.
    known |= set(rename)
    # De mas largo a mas corto, para que un id que es prefijo de otro no
    # corrompa la sustitucion.
    ordered_renames = sorted(
        (pair for pair in rename.items() if pair[0] != pair[1]),
        key=lambda pair: len(pair[0]),
        reverse=True,
    )
    ordered_bindings = sorted(block_cell_ids.items(), key=lambda pair: len(pair[0]), reverse=True)

    def rewrite(expression: str) -> str:
        """Reescribe ids tecnicos a nombres del motor y celdas de bloque."""
        for old, new in ordered_renames:
            if old in expression:
                expression = expression.replace(old, new)
        for identifier, binding in ordered_bindings:
            if identifier in expression:
                expression = expression.replace(identifier, binding)
        return expression

    # --- bloques ---------------------------------------------------------------
    order = 0
    #: La cuadricula de captura de la hoja es fija: siempre existen todas sus
    #: filas (las vacias producen ""). Los bloques de composicion y empuje, en
    #: cambio, tienen tantas filas como patrones se seleccionen.
    fixed_grid = {"linealidad", "repetibilidad", "excentricidad"}
    for spec in blocks:
        rows = spec.last_row - spec.first_row + 1
        result.blocks.append(
            {
                "name": spec.name,
                "min_rows": rows if spec.name in fixed_grid else 0,
                "max_rows": rows,
                "description": spec.description,
                "display_order": len(result.blocks),
            }
        )
        columns_by_letter = {letter: column for letter, (column, _, _) in spec.columns.items()}
        for letter, (column, role, anchor) in spec.columns.items():
            order += 1
            variable: dict[str, Any] = {
                "key": column,
                "block_name": spec.name,
                "role": role,
                "data_type": "text" if column == "codigo" else "number",
                "required": False,
                "pending_approval": True,
                "display_order": order,
                "provenance": {
                    "sheet": spec.sheet,
                    "cell": f"{letter}{spec.first_row}:{letter}{spec.last_row}",
                },
                "description": f"Columna {letter} del bloque {spec.name}.",
            }
            if column in spec.generated:
                formula, origin = spec.generated[column]
                variable["formula"] = formula
                variable["provenance"]["note"] = origin
            elif anchor is not None:
                source = by_cell.get((spec.sheet, anchor))
                if source is None:
                    result.blocked.append(
                        {
                            "sheet": spec.sheet,
                            "cell": anchor,
                            "reasons": ["formula no encontrada"],
                        }
                    )
                    continue
                ctx = context(
                    spec.sheet,
                    RowContext(
                        block=spec.name,
                        current_row=spec.first_row,
                        first_row=spec.first_row,
                        last_row=spec.last_row,
                        columns_by_letter=columns_by_letter,
                        excel_table=spec.excel_table,
                        columns_by_name=spec.columns_by_name,
                    ),
                )
                translation = translate_with_context(source, ctx)
                if not translation.translated:
                    result.blocked.append(
                        {
                            "sheet": spec.sheet,
                            "cell": anchor,
                            "formula": source,
                            "reasons": translation.blockers,
                        }
                    )
                    continue
                variable["formula"] = rewrite(translation.expression or "")
                variable["provenance"]["note"] = source[:900]
            result.variables.append(variable)

    # --- entradas, constantes y sumas -------------------------------------------
    for name, data_type, description, sheet, cell in CHAIN_INPUTS:
        order += 1
        result.variables.append(
            {
                "key": name,
                "role": "input",
                "data_type": data_type,
                "required": False,
                "pending_approval": True,
                "description": description,
                "display_order": order,
                "provenance": {"sheet": sheet, "cell": cell},
            }
        )
    for name, value, data_type, sheet, cell in constants:
        if value is None:
            result.blocked.append(
                {"sheet": sheet, "cell": cell, "reasons": ["constante sin valor en el libro"]}
            )
            continue
        order += 1
        variable = {
            "key": name,
            "role": "constant",
            "data_type": data_type,
            "constant_value": value,
            "required": True,
            "pending_approval": True,
            "description": f"Constante del metodo ({sheet}!{cell}).",
            "display_order": order,
            "provenance": {"sheet": sheet, "cell": cell},
        }
        if data_type == "number" and value == 0 and literals.get((sheet, cell)) is None:
            variable["provenance"]["note"] = (
                "celda vacia en el original; Excel la trata como 0 en aritmetica"
            )
        result.variables.append(variable)

    for name, formula, origin, original in sums:
        order += 1
        result.variables.append(
            {
                "key": name,
                "role": "intermediate",
                "data_type": "number",
                "required": False,
                "pending_approval": True,
                "formula": formula,
                "description": "Suma de la composicion de masas del punto.",
                "display_order": order,
                "provenance": {
                    "sheet": origin.partition("!")[0],
                    "cell": origin.partition("!")[2],
                    "note": original,
                },
            }
        )

    # --- escalares de la cadena, celda a celda ----------------------------------
    for sheet, cell, name, role, unit in chain_scalars:
        source = by_cell.get((sheet, cell))
        if source is None:
            result.blocked.append(
                {"sheet": sheet, "cell": cell, "reasons": ["formula no encontrada"]}
            )
            continue
        translation = translate_with_context(source, context(sheet))
        if not translation.translated:
            result.blocked.append(
                {
                    "sheet": sheet,
                    "cell": cell,
                    "formula": source,
                    "reasons": translation.blockers,
                }
            )
            continue
        order += 1
        variable = {
            "key": name,
            "role": role,
            "data_type": "number",
            "required": False,
            "pending_approval": True,
            "formula": rewrite(translation.expression or ""),
            "display_order": order,
            "description": "Formula importada del original; regla pendiente de aprobacion.",
            "provenance": {"sheet": sheet, "cell": cell, "note": source[:900]},
        }
        if unit is not None:
            variable["unit"] = unit
        result.variables.append(variable)

    # --- semantica comprensible -------------------------------------------------
    # Cada variable recibe su nombre y descripcion metrologica del catalogo
    # semantico; lo que no tiene evidencia queda marcado para Metrocal.
    for variable in result.variables:
        meaning = describe(variable["key"], variable.get("block_name", ""))
        original = variable.get("description", "")
        variable["description"] = meaning["nombre"] + ". " + meaning["descripcion"]
        if meaning["pendiente_confirmar"]:
            variable["description"] += " [SIGNIFICADO PENDIENTE DE CONFIRMAR]"
        provenance = variable.setdefault("provenance", {})
        note = provenance.get("note", "")
        if original and original not in variable["description"] and not note:
            provenance["note"] = original

    return result
