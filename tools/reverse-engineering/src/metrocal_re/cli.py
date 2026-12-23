"""Interfaz de linea de comandos de las herramientas de ingenieria inversa."""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

from metrocal_re import __version__
from metrocal_re.evidence import (
    DocumentFingerprint,
    build_manifest,
    verify_manifest,
    write_manifest,
)
from metrocal_re.inventory import build_inventory, write_inventory


def build_parser() -> argparse.ArgumentParser:
    """Construye el analizador de argumentos."""
    parser = argparse.ArgumentParser(
        prog="metrocal-re",
        description="Herramientas de ingenieria inversa de los metodos de Metrocal.",
    )
    parser.add_argument("--version", action="version", version=f"metrocal-re {__version__}")
    subcommands = parser.add_subparsers(dest="command", required=True)

    hash_cmd = subcommands.add_parser(
        "hash", help="registra el hash SHA-256 de los documentos originales"
    )
    hash_cmd.add_argument("directory", type=Path, help="directorio con los documentos originales")
    hash_cmd.add_argument("--output", type=Path, required=True, help="archivo JSON de salida")

    verify_cmd = subcommands.add_parser(
        "verify", help="comprueba que los documentos coinciden con un manifiesto"
    )
    verify_cmd.add_argument("directory", type=Path)
    verify_cmd.add_argument("--manifest", type=Path, required=True)

    inventory_cmd = subcommands.add_parser(
        "inventory", help="genera el inventario de formulas de un libro de Excel"
    )
    inventory_cmd.add_argument("workbook", type=Path)
    inventory_cmd.add_argument("--output", type=Path, required=True)

    analyze_cmd = subcommands.add_parser(
        "analyze",
        help="ejecuta la ingenieria inversa completa y genera los entregables",
    )
    analyze_cmd.add_argument(
        "--sources",
        type=Path,
        default=Path("sources/NI-MCIT-B-01"),
        help="directorio con el inventario OOXML y la documentacion de origen",
    )
    analyze_cmd.add_argument(
        "--output",
        type=Path,
        default=Path("outputs/NI-MCIT-B-01"),
        help="directorio donde se escriben los artefactos",
    )

    fill_cmd = subcommands.add_parser(
        "fill", help="escribe un caso de calibracion en una copia del libro"
    )
    fill_cmd.add_argument("case", type=Path, help="caso de calibracion en JSON")
    fill_cmd.add_argument("--template", type=Path, required=True)
    fill_cmd.add_argument("--output", type=Path, required=True)
    fill_cmd.add_argument("--expect-sha256", default=None, help="hash esperado de la plantilla")

    import_cmd = subcommands.add_parser(
        "import-method",
        help="convierte los artefactos de la fase 1 en configuracion del motor",
    )
    import_cmd.add_argument(
        "--expanded",
        type=Path,
        default=Path("outputs/NI-MCIT-B-01/expanded-formulas.json"),
    )
    import_cmd.add_argument("--sheet", action="append", default=None)
    import_cmd.add_argument("--rows", default=None, help="rango inclusivo, p. ej. 22-55")
    import_cmd.add_argument("--limit", type=int, default=400)
    import_cmd.add_argument("--output", type=Path, required=True)

    chain_cmd = subcommands.add_parser(
        "import-chain",
        help="construye la cadena metrologica ejecutable de NI-MCIT-B-01",
    )
    chain_cmd.add_argument("--sources", type=Path, default=Path("sources/NI-MCIT-B-01"))
    chain_cmd.add_argument("--output", type=Path, required=True)

    results_cmd = subcommands.add_parser(
        "results", help="lee los resultados de un libro ya recalculado"
    )
    results_cmd.add_argument("workbook", type=Path)
    results_cmd.add_argument("--case", type=Path, required=True)
    results_cmd.add_argument("--output", type=Path, default=None)

    return parser


def main(argv: list[str] | None = None) -> int:
    """Punto de entrada. Devuelve el codigo de salida del proceso."""
    args = build_parser().parse_args(argv)

    try:
        if args.command == "hash":
            manifest = build_manifest(args.directory)
            write_manifest(manifest, args.output)
            print(f"{len(manifest)} documento(s) registrados en {args.output}")
            return 0

        if args.command == "verify":
            raw = json.loads(args.manifest.read_text(encoding="utf-8"))
            manifest = [DocumentFingerprint(**item) for item in raw["documents"]]
            problems = verify_manifest(args.directory, manifest)
            if problems:
                for problem in problems:
                    print(f"DISCREPANCIA: {problem}", file=sys.stderr)
                return 1
            print(f"{len(manifest)} documento(s) coinciden con el manifiesto")
            return 0

        if args.command == "analyze":
            from metrocal_re.reporting.artifacts import generate

            result = generate(args.sources, args.output)
            print(f"artefactos escritos en {args.output}")
            for name, size in sorted(result.files.items()):
                print(f"  {size / 1024:>10.1f} KiB  {name}")
            print("\nmetricas:")
            for key, value in result.metrics.items():
                print(f"  {key}: {value}")
            return 0

        if args.command == "fill":
            from metrocal_re.pipeline.case import CalibrationCase
            from metrocal_re.pipeline.fill import fill

            case = CalibrationCase.from_json(args.case)
            report = fill(args.template, args.output, case, expected_sha256=args.expect_sha256)
            print(f"caso {case.case_id}: {report.count} celdas escritas")
            print(f"  plantilla sha256: {report.template_sha256[:16]}...")
            print(f"  libro generado:   {report.workbook}")
            for warning in report.warnings:
                print(f"  AVISO: {warning}", file=sys.stderr)
            if case.is_synthetic:
                print("  ATENCION: caso sintetico, no es evidencia de exactitud")
            return 0

        if args.command == "import-method":
            from metrocal_re.pipeline.import_method import import_method

            rows = None
            if args.rows:
                first, _, last = args.rows.partition("-")
                rows = (int(first), int(last or first))
            sheets = set(args.sheet or ["Calibración"])
            imported = import_method(args.expanded, sheets=sheets, rows=rows, limit=args.limit)
            args.output.parent.mkdir(parents=True, exist_ok=True)
            args.output.write_text(
                json.dumps(imported.to_dict(), indent=2, ensure_ascii=False) + "\n",
                encoding="utf-8",
            )
            print(f"configuracion escrita en {args.output}")
            for key, value in imported.counts.items():
                print(f"  {key}: {value}")
            return 0

        if args.command == "import-chain":
            from metrocal_re.pipeline.import_b01 import build

            chain = build(args.sources)
            args.output.parent.mkdir(parents=True, exist_ok=True)
            args.output.write_text(
                json.dumps(chain.to_dict(), indent=2, ensure_ascii=False) + "\n",
                encoding="utf-8",
            )
            print(f"cadena escrita en {args.output}")
            for key, value in chain.to_dict()["counts"].items():
                print(f"  {key}: {value}")
            for item in chain.blocked:
                print(f"  BLOQUEADA {item['sheet']}!{item['cell']}: {item['reasons'][0][:70]}")
            return 0

        if args.command == "results":
            from metrocal_re.pipeline.case import CalibrationCase
            from metrocal_re.pipeline.results import read

            case = CalibrationCase.from_json(args.case)
            results = read(
                args.workbook,
                case.equipment.unit,
                len(case.linearity),
                additional_table_unit=case.additional_table_unit,
            )
            payload = {"case": case.to_dict(), "results": results.to_dict()}
            if args.output:
                args.output.parent.mkdir(parents=True, exist_ok=True)
                args.output.write_text(
                    json.dumps(payload, indent=2, ensure_ascii=False) + "\n",
                    encoding="utf-8",
                )
                print(f"resultados escritos en {args.output}")
            else:
                print(json.dumps(payload, indent=2, ensure_ascii=False))
            if results.has_errors:
                for message in results.errors_found:
                    print(f"  ERROR EN CELDA: {message}", file=sys.stderr)
                return 1
            return 0

        if args.command == "inventory":
            inventory = build_inventory(args.workbook)
            write_inventory(inventory, args.output)
            repetidas = len(inventory.shared_formulas())
            print(
                f"{inventory.formula_count} formula(s) en {len(inventory.sheets)} hoja(s); "
                f"{repetidas} grupo(s) de formulas repetidas -> {args.output}"
            )
            return 0
    except (FileNotFoundError, KeyError, json.JSONDecodeError) as error:
        print(f"error: {error}", file=sys.stderr)
        return 2

    return 2


if __name__ == "__main__":
    raise SystemExit(main())
