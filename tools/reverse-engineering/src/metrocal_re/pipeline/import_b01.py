"""Importador de la cadena metrologica de NI-MCIT-B-01.

Construye una configuracion **ejecutable** del motor con los subprocesos
F-M del metodo piloto: linealidad, repetibilidad, excentricidad, presupuesto
de incertidumbre, grados de libertad, factor de cobertura, incertidumbre
expandida y la regla de CMC.

Cada formula procede **literalmente** del libro original (via el artefacto de
formulas expandidas) y se traduce con el traductor v2. Lo que no se puede
traducir queda declarado como entrada pendiente con su motivo: no se inventa
ninguna regla ni se sustituye una formula por una constante.

Toda la configuracion nace con `pending_approval = true`: ninguna regla del
metodo ha sido aprobada por el responsable metrologico.
"""

from __future__ import annotations

import json
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

from metrocal_re.ooxml.xlsx import extract
from metrocal_re.pipeline.materialize import (
    discover_named_ranges,
    discover_static_ranges,
)
from metrocal_re.pipeline.translate_dsl import (
    RowContext,
    TranslationContext,
    technical_id,
    translate_with_context,
)

#: Hoja principal de captura.
SHEET_CAL = "Calibración"
#: Hoja de incertidumbre.
SHEET_KU = "kU(E)"
#: Hoja de capacidad de medicion.
SHEET_CMC = "CMC"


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


#: Los tres bloques repetibles de la cadena, tal como viven en la hoja.
BLOCKS: tuple[BlockSpec, ...] = (
    BlockSpec(
        name="linealidad",
        sheet=SHEET_CAL,
        first_row=23,
        last_row=33,
        columns={
            "C": ("masa_conv", "input", None),
            "D": ("indicacion", "input", None),
            "E": ("sin_carga", "input", None),
            "F": ("indicacion_corr", "intermediate", "F23"),
            "G": ("error_ind", "result", "G23"),
        },
        description=(
            "Puntos de linealidad (filas 23-33 del original). La masa "
            "convencional se captura: su formula original usa CHOOSE por "
            "punto, pendiente de modelar."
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
)

#: Rangos del original que corresponden a columnas de bloque del motor.
RANGE_BINDINGS: dict[tuple[str, str], str] = {
    (SHEET_CAL, "G40:G44"): "repetibilidad__diferencia",
    (SHEET_CAL, "E40:E44"): "repetibilidad__indicacion",
    (SHEET_CAL, "H51:H55"): "excentricidad__desviacion",
    (SHEET_CAL, "F23:F33"): "linealidad__indicacion_corr",
    (SHEET_CAL, "G23:G33"): "linealidad__error_ind",
}

#: Escalares de la cadena: (hoja, celda, nombre, papel, unidad).
#: Los nombres semanticos solo se usan donde el propio libro los nombra
#: (`u_rep` y `u_ecc` son nombres definidos del original).
CHAIN_SCALARS: tuple[tuple[str, str, str, str, str | None], ...] = (
    (SHEET_CAL, "G45", "u_rep", "result", None),
    (SHEET_CAL, "C52", "c_calibracion_c52", "intermediate", None),
    (SHEET_CAL, "C53", "c_calibracion_c53", "intermediate", None),
    (SHEET_CAL, "C54", "u_ecc", "result", None),
    (SHEET_KU, "H12", "c_ku_e_h12", "intermediate", "kg"),
    (SHEET_KU, "H13", "c_ku_e_h13", "intermediate", "kg"),
    (SHEET_KU, "H14", "c_ku_e_h14", "intermediate", "kg"),
    (SHEET_KU, "H15", "c_ku_e_h15", "intermediate", "kg"),
    (SHEET_KU, "H16", "c_ku_e_h16", "intermediate", "kg"),
    (SHEET_KU, "H17", "c_ku_e_h17", "intermediate", "kg"),
    (SHEET_KU, "H18", "c_ku_e_h18", "intermediate", "kg"),
    (SHEET_KU, "H19", "c_ku_e_h19", "intermediate", "kg"),
    (SHEET_KU, "H20", "c_ku_e_h20", "result", "kg"),
    (SHEET_KU, "G38", "c_ku_e_g38", "intermediate", None),
    (SHEET_KU, "G39", "c_ku_e_g39", "intermediate", None),
    (SHEET_KU, "G40", "c_ku_e_g40", "intermediate", None),
    (SHEET_KU, "G41", "c_ku_e_g41", "intermediate", None),
    (SHEET_KU, "H42", "c_ku_e_h42", "intermediate", None),
    (SHEET_KU, "G51", "c_ku_e_g51", "intermediate", None),
    (SHEET_KU, "H51", "c_ku_e_h51", "result", None),
    (SHEET_KU, "U21", "c_ku_e_u21", "intermediate", None),
    (SHEET_KU, "W21", "c_ku_e_w21", "intermediate", None),
    (SHEET_KU, "X21", "c_ku_e_x21", "result", None),
    (SHEET_CMC, "M16", "c_cmc_m16", "result", None),
)

#: Entradas manuales de la cadena: (nombre, tipo, descripcion, origen).
CHAIN_INPUTS: tuple[tuple[str, str, str, str], ...] = (
    (
        "UnidadEscala",
        "text",
        "Unidad de la escala del instrumento (g, kg o lb).",
        "Calibración!C15",
    ),
    (
        "UnidadPatron",
        "text",
        "Unidad de los patrones (nombre definido del libro).",
        "Calibración!C40",
    ),
    ("c_ku_e_e4", "number", "Resolucion d del instrumento (kU(E)!E4).", "kU(E)!E4"),
    (
        "c_ku_e_e5",
        "number",
        "Parametro E5 del presupuesto (significado por confirmar).",
        "kU(E)!E5",
    ),
    (
        "c_ku_e_e6",
        "number",
        "Interruptor de conveccion (kU(E)!E6; regla por confirmar).",
        "kU(E)!E6",
    ),
    (
        "sigma_c1",
        "number",
        "Contribucion del certificado de los patrones (calculada en la "
        "composicion de masas, subproceso aun no importado).",
        "nombre definido",
    ),
    ("sigma_D1", "number", "Contribucion por deriva de los patrones (idem).", "nombre definido"),
    ("sigma_b1", "number", "Contribucion por empuje del aire (idem).", "nombre definido"),
    ("sigma_conv1", "number", "Contribucion por conveccion (idem).", "nombre definido"),
    (
        "c_calibracion_c50",
        "number",
        "Masa nominal del punto de excentricidad (C50: usa CHOOSE, pendiente de modelar).",
        "Calibración!C50",
    ),
    (
        "c_cmc_j16",
        "number",
        "Punto de referencia de la fila CMC (J16; su cadena aun no esta importada).",
        "CMC!J16",
    ),
)


@dataclass
class ImportResult:
    """Configuracion lista para cargar en la plataforma."""

    blocks: list[dict[str, Any]] = field(default_factory=list)
    variables: list[dict[str, Any]] = field(default_factory=list)
    reference_tables: list[dict[str, Any]] = field(default_factory=list)
    #: Celdas de la cadena que no pudieron traducirse, con su motivo.
    blocked: list[dict[str, Any]] = field(default_factory=list)

    def to_dict(self) -> dict[str, Any]:
        """Documento serializable."""
        return {
            "schema": "metrocal/method-import/2",
            "statement": (
                "Cadena metrologica derivada de ingenieria inversa. Todas las "
                "reglas estan pendientes de aprobacion: los resultados son "
                "provisionales y no sustentan certificados oficiales."
            ),
            "counts": {
                "blocks": len(self.blocks),
                "variables": len(self.variables),
                "reference_tables": len(self.reference_tables),
                "blocked": len(self.blocked),
            },
            "blocks": self.blocks,
            "variables": self.variables,
            "reference_tables": self.reference_tables,
            "blocked": self.blocked,
        }


def _block_bindings() -> dict[tuple[str, str], str]:
    """Celda del original -> expresion `elemento(...)` de su columna de bloque."""
    bindings: dict[tuple[str, str], str] = {}
    for spec in BLOCKS:
        for letter, (column, _, _) in spec.columns.items():
            for row in range(spec.first_row, spec.last_row + 1):
                position = row - spec.first_row + 1
                bindings[(spec.sheet, f"{letter}{row}")] = (
                    f"elemento({spec.name}__{column}, {position})"
                )
    return bindings


def build(sources: Path) -> ImportResult:
    """Construye la configuracion de la cadena desde los artefactos reales."""
    expanded = json.loads(
        (sources.parent.parent / "outputs/NI-MCIT-B-01/expanded-formulas.json").read_text()
    )
    inventory = json.loads((sources / "inventario_ooxml.json").read_text())
    workbook = extract(sources / "ni_mcit_b_01.xlsx", inventory["sha256"])

    by_cell = {(f["sheet"], f["cell"]): f["expanded"] for f in expanded["formulas"]}
    literals = {(v.sheet, v.cell): v.value for v in workbook.values}

    result = ImportResult()

    # --- identificadores conocidos ----------------------------------------
    known: set[str] = {name for name, *_ in CHAIN_INPUTS}
    known |= {name for _, _, name, _, _ in CHAIN_SCALARS}
    name_map = {"u_rep": "u_rep", "u_ecc": "u_ecc"}
    for name, *_ in CHAIN_INPUTS:
        name_map.setdefault(name, name)
    # `punto1..punto10` son nombres definidos capturables.
    for index in range(1, 11):
        known.add(f"punto{index}")
        name_map[f"punto{index}"] = f"punto{index}"

    block_bindings = _block_bindings()
    # Las celdas de bloque son conocidas para el traductor: despues se
    # reescriben a `elemento(columna, fila)` sobre la expresion resultante.
    block_cell_ids = {
        technical_id(sheet, cell): binding for (sheet, cell), binding in block_bindings.items()
    }
    known |= set(block_cell_ids)

    # --- tablas materializadas automaticamente ------------------------------
    chain_cells = {(s, c) for s, c, *_ in CHAIN_SCALARS}
    chain_formulas = [f for f in expanded["formulas"] if (f["sheet"], f["cell"]) in chain_cells]
    static_ranges = discover_static_ranges(chain_formulas, workbook)
    named_ranges = discover_named_ranges(
        inventory.get("defined_names", []), workbook, expanded["formulas"]
    )
    range_tables = {k: m.engine_name for k, m in static_ranges.items()}
    name_tables = {n: m.engine_name for n, m in named_ranges.items()}

    emitted_tables: set[str] = set()
    for materialized in list(static_ranges.values()) + list(named_ranges.values()):
        if materialized.engine_name in emitted_tables:
            continue
        emitted_tables.add(materialized.engine_name)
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

    # --- bloques -------------------------------------------------------------
    order = 0
    for spec in BLOCKS:
        result.blocks.append(
            {
                "name": spec.name,
                "min_rows": 0,
                "max_rows": spec.last_row - spec.first_row + 1,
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
                "data_type": "number",
                "required": False,
                "pending_approval": True,
                "display_order": order,
                "provenance": {
                    "sheet": spec.sheet,
                    "cell": f"{letter}{spec.first_row}:{letter}{spec.last_row}",
                },
                "description": f"Columna {letter} del bloque {spec.name}.",
            }
            if anchor is not None:
                source = by_cell.get((spec.sheet, anchor))
                if source is None:
                    result.blocked.append(
                        {"sheet": spec.sheet, "cell": anchor, "reasons": ["formula no encontrada"]}
                    )
                    continue
                ctx = TranslationContext(
                    sheet=spec.sheet,
                    known=known,
                    name_map=name_map,
                    range_bindings=RANGE_BINDINGS,
                    range_tables=range_tables,
                    name_tables=name_tables,
                    row=RowContext(
                        block=spec.name,
                        current_row=spec.first_row,
                        first_row=spec.first_row,
                        last_row=spec.last_row,
                        columns_by_letter=columns_by_letter,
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
                variable["formula"] = translation.expression
                variable["provenance"]["note"] = source[:900]
            result.variables.append(variable)

    # --- entradas escalares ---------------------------------------------------
    for name, data_type, description, origin in CHAIN_INPUTS:
        order += 1
        sheet, _, cell = origin.partition("!")
        result.variables.append(
            {
                "key": name,
                "role": "input",
                "data_type": data_type,
                "required": False,
                "pending_approval": True,
                "description": description,
                "display_order": order,
                "provenance": {"sheet": sheet, "cell": cell or origin},
            }
        )
    for index in range(1, 11):
        order += 1
        result.variables.append(
            {
                "key": f"punto{index}",
                "role": "input",
                "data_type": "number",
                "required": False,
                "pending_approval": True,
                "description": f"Punto de calibracion {index} (nombre definido del libro).",
                "display_order": order,
                "provenance": {"sheet": SHEET_CAL, "cell": "O3 y siguientes"},
            }
        )

    # --- constantes de CMC, con sus valores reales del libro -------------------
    for cell in ("J6", "J7", "K6", "K7", "K8"):
        value = literals.get((SHEET_CMC, cell))
        if value is None:
            continue
        order += 1
        key = technical_id(SHEET_CMC, cell)
        known.add(key)
        result.variables.append(
            {
                "key": key,
                "role": "constant",
                "data_type": "number",
                "constant_value": value,
                "required": True,
                "pending_approval": True,
                "description": f"Parametro CMC {cell} (valor literal del libro).",
                "display_order": order,
                "provenance": {"sheet": SHEET_CMC, "cell": cell},
            }
        )

    # --- escalares de la cadena -------------------------------------------------
    rename = {technical_id(s, c): name for s, c, name, _, _ in CHAIN_SCALARS}
    for sheet, cell, name, role, unit in CHAIN_SCALARS:
        source = by_cell.get((sheet, cell))
        if source is None:
            result.blocked.append(
                {"sheet": sheet, "cell": cell, "reasons": ["formula no encontrada"]}
            )
            continue
        ctx = TranslationContext(
            sheet=sheet,
            known=known | set(rename.values()),
            name_map=name_map,
            range_bindings=RANGE_BINDINGS,
            range_tables=range_tables,
            name_tables=name_tables,
        )
        # Las referencias a celdas de bloque y a otras celdas de la cadena se
        # reescriben a sus identificadores del motor.
        ctx.known |= set(rename)
        translation = translate_with_context(source, ctx)
        if not translation.translated:
            result.blocked.append(
                {"sheet": sheet, "cell": cell, "formula": source, "reasons": translation.blockers}
            )
            continue
        expression = translation.expression or ""
        for old, new in rename.items():
            if old != new:
                expression = expression.replace(old, new)
        # Celdas de bloque referenciadas como escalares -> elemento(...).
        for (b_sheet, b_cell), binding in block_bindings.items():
            identifier = technical_id(b_sheet, b_cell)
            if identifier in expression:
                expression = expression.replace(identifier, binding)
        order += 1
        variable = {
            "key": name,
            "role": role,
            "data_type": "number",
            "required": False,
            "pending_approval": True,
            "formula": expression,
            "display_order": order,
            "description": "Formula importada del original; regla pendiente de aprobacion.",
            "provenance": {"sheet": sheet, "cell": cell, "note": source[:900]},
        }
        if unit is not None:
            variable["unit"] = unit
        result.variables.append(variable)

    return result
