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
