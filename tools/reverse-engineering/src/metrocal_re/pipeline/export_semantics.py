"""Genera el modulo TypeScript de semantica de la web.

Unica fuente: `semantics.py`. Este script vuelca `SUBPROCESSES`, la semantica
de las variables del metodo importado y `TABLE_COLUMNS` a
`apps/web/src/features/methods/semantics.gen.ts`, de modo que la web nunca
redacte significados por su cuenta.

Uso:
    python -m metrocal_re.pipeline.export_semantics \
        --method outputs/NI-MCIT-B-01/method-full.json \
        --out ../../apps/web/src/features/methods/semantics.gen.ts
"""

from __future__ import annotations

import argparse
import json
from pathlib import Path

from metrocal_re.pipeline.semantics import SUBPROCESSES, TABLE_COLUMNS, describe

HEADER = """// ARCHIVO GENERADO — no editar a mano.
// Fuente: tools/reverse-engineering/.../semantics.py (catálogo semántico).
// Regenerar: python -m metrocal_re.pipeline.export_semantics
"""

FOOTER = """
/** Nombre comprensible de una variable; si no hay semántica, su id. */
export function semanticName(qualified: string): string {
  return SEMANTICS[qualified]?.[0] ?? qualified;
}

/** Clave del subproceso de una variable ('presupuesto' por omisión). */
export function subprocessOf(qualified: string): string {
  return SEMANTICS[qualified]?.[1] ?? 'presupuesto';
}

/** Etiqueta de una columna de tabla de referencia; si no hay, su nombre. */
export function tableColumnLabel(table: string, index: number, fallback: string): string {
  return TABLE_COLUMNS[table]?.[index]?.[0] || fallback;
}
"""


def _ts(value: str) -> str:
    """Literal TypeScript de una cadena, con comillas simples."""
    return "'" + value.replace("\\", "\\\\").replace("'", "\\'") + "'"


def generate(method_path: Path) -> str:
    """Construye el contenido completo del modulo generado."""
    method = json.loads(method_path.read_text())
    lines: list[str] = [HEADER]

    lines.append("/** Etiquetas de los subprocesos metrológicos, en orden de flujo. */")
    lines.append("export const SUBPROCESSES: Record<string, string> = {")
    for key, label in SUBPROCESSES.items():
        lines.append(f"  {json.dumps(key)}: {json.dumps(label, ensure_ascii=False)},")
    lines.append("};")
    lines.append("")

    lines.append("/** id calificado -> [nombre comprensible, clave de subproceso, pendiente]. */")
    lines.append("export const SEMANTICS: Record<string, [string, string, boolean]> = {")
    for variable in method["variables"]:
        key = variable["key"]
        block = variable.get("block_name", "") or ""
        qualified = f"{block}__{key}" if block else key
        meaning = describe(key, block)
        pending = "true" if meaning["pendiente_confirmar"] else "false"
        lines.append(
            f"  {_ts(qualified)}: [{_ts(meaning['nombre'])}, "
            f"{_ts(meaning['subproceso'])}, {pending}],"
        )
    lines.append("};")
    lines.append("")

    lines.append("/** Columnas de tablas de referencia: [etiqueta, unidad, regla documentada]. */")
    lines.append("export const TABLE_COLUMNS: Record<string, [string, string, string][]> = {")
    for table, columns in TABLE_COLUMNS.items():
        lines.append(f"  {_ts(table)}: [")
        for label, unit, rule in columns:
            lines.append(f"    [{_ts(label)}, {_ts(unit)}, {_ts(rule)}],")
        lines.append("  ],")
    lines.append("};")
    lines.append(FOOTER)
    return "\n".join(lines)


def main() -> None:
    """Punto de entrada del generador."""
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--method", type=Path, required=True, help="method-full.json importado")
    parser.add_argument("--out", type=Path, required=True, help="ruta del semantics.gen.ts")
    arguments = parser.parse_args()
    arguments.out.write_text(generate(arguments.method))
    print(f"generado {arguments.out}")


if __name__ == "__main__":
    main()
