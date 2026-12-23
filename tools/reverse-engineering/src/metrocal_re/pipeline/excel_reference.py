"""Recalculo de referencia con Microsoft Excel.

Para cada caso del golden master, este modulo:

1. copia el libro original (verificando su hash SHA-256) a un archivo de
   trabajo que NUNCA sustituye a la fuente;
2. genera un AppleScript que abre la copia en Microsoft Excel, limpia las
   areas de captura, escribe las entradas del caso en sus coordenadas
   originales, fuerza el recalculo y lee todas las celdas que el motor
   exporta, volcando `hoja!celda<TAB>valor` a un archivo de texto;
3. convierte esa salida en `<caso>.expected.json` con la evidencia del
   recalculo (version de Excel, instante, hash de la fuente).

El sistema de referencia es Microsoft Excel: ni LibreOffice, ni valores en
cache, ni el propio motor. El libro se cierra SIN guardar: la copia queda
intacta y el recalculo es reproducible.

Celdas que NO se escriben aunque el modelo de la plataforma las capture:

- `Calibración!C40` (UnidadPatron): en el original es la formula
  `=UnidadEscala`; se exige que el caso use la misma unidad en ambas.
- `kU(E)!AB7:AB56` (codigos del empuje): el original los deriva solo
  (lista DISTINCT via `Calibración!CS`).
"""

from __future__ import annotations

import datetime as dt
import hashlib
import json
import re
import shutil
import subprocess
from dataclasses import dataclass
from pathlib import Path
from typing import Any

# Este modulo se ejecuta con el Python del anfitrion (osascript no existe en
# el contenedor), asi que no importa nada del resto del paquete.
_CELL = re.compile(r"^([A-Z]+)(\d+)$")


class _CellRef:
    """Referencia minima columna/fila para este modulo."""

    def __init__(self, column_letters: str, row: int) -> None:
        self.column_letters = column_letters
        self.row = row


def _parse_cell(text: str) -> _CellRef:
    match = _CELL.match(text)
    if match is None:
        raise ValueError(f"celda ilegible: {text!r}")
    return _CellRef(match.group(1), int(match.group(2)))


#: Hash esperado del libro original; si no coincide, no se trabaja.
SOURCE_SHA256 = "e01ea0334e9f3daf76868e552e44acf5589aa0217c998af0b9f0032fd0f76a18"

#: Entradas que no se escriben porque el original las deriva.
SKIP_WRITE_KEYS = {"UnidadPatron", "empuje__codigo"}

#: Areas de captura que se limpian antes de escribir cada caso.
CLEAR_RANGES: tuple[tuple[str, str], ...] = (
    ("Calibración", "D23:E33"),
    ("Calibración", "E40:F44"),
    ("Calibración", "E51:F55"),
    # Columnas de codigos de los diez puntos de la composicion.
    ("Calibración", "M5:M54"),
    ("Calibración", "T5:T54"),
    ("Calibración", "AA5:AA54"),
    ("Calibración", "AH5:AH54"),
    ("Calibración", "AO5:AO54"),
    ("Calibración", "AV5:AV54"),
    ("Calibración", "BC5:BC54"),
    ("Calibración", "BJ5:BJ54"),
    ("Calibración", "BQ5:BQ54"),
    ("Calibración", "BX5:BX54"),
    ("kU(E)", "E6"),
)


@dataclass(frozen=True)
class CellWrite:
    """Una escritura: valor del caso en su coordenada original."""

    sheet: str
    cell: str
    value: Any


def _engine_scalar(value: dict[str, Any]) -> Any:
    """Valor plano de un EngineValue escalar; ausente -> None."""
    kind = value.get("kind")
    if kind in ("number", "text", "boolean"):
        return value.get("value")
    return None


def case_writes(export: dict[str, Any]) -> list[CellWrite]:
    """Escrituras de un caso: cada entrada legitima en su celda original."""
    writes: list[CellWrite] = []
    for item in export["values"]:
        if item.get("role") != "input" or item["key"] in SKIP_WRITE_KEYS:
            continue
        sheet = item.get("sheet")
        ref = item.get("cell") or ""
        if not sheet or not ref:
            continue
        held = item["value"]
        if held.get("kind") == "array":
            start, _, end = ref.partition(":")
            first = _parse_cell(start)
            last = _parse_cell(end or start)
            column = start.rstrip("0123456789")
            cells = held.get("value") or []
            for offset in range(last.row - first.row + 1):
                row_value = _engine_scalar(cells[offset]) if offset < len(cells) else None
                if row_value is not None:
                    writes.append(CellWrite(sheet, f"{column}{first.row + offset}", row_value))
        else:
            scalar = _engine_scalar(held)
            if scalar is not None:
                writes.append(CellWrite(sheet, ref.partition(":")[0], scalar))
    return writes


def case_reads(export: dict[str, Any]) -> list[tuple[str, str]]:
    """Rangos a leer: toda coordenada original presente en la exportacion."""
    reads: set[tuple[str, str]] = set()
    for item in export["values"]:
        sheet = item.get("sheet")
        ref = item.get("cell") or ""
        if sheet and ref:
            reads.add((sheet, ref))
    return sorted(reads)


def _applescript_literal(value: Any) -> str:
    """Valor como literal de AppleScript (texto entre comillas, numero tal cual)."""
    if isinstance(value, bool):
        return "true" if value else "false"
    if isinstance(value, (int, float)):
        return repr(float(value))
    text = str(value).replace("\\", "\\\\").replace('"', '\\"')
    return f'"{text}"'


#: Celdas cuyo valor se extrae ademas con precision binaria completa, via
#: formulas =TEXT(...) en una hoja temporal que nunca se guarda: la cadena de
#: resultados finales y sus contribuciones.
def precision_cells() -> list[tuple[str, str]]:
    """Celdas del pase de precision completa (17 cifras significativas)."""
    cells: list[tuple[str, str]] = [
        ("Calibración", "G45"),
        ("Calibración", "C52"),
        ("Calibración", "C53"),
        ("Calibración", "C54"),
    ]
    for column in "HIJKLMNOPQ":
        for row in range(12, 21):
            cells.append(("kU(E)", f"{column}{row}"))
    for row in range(51, 61):
        cells.append(("kU(E)", f"G{row}"))
        cells.append(("kU(E)", f"H{row}"))
    for column in "TUVWXY":
        for row in range(21, 32):
            cells.append(("kU(E)", f"{column}{row}"))
    for column in "JLM":
        for row in range(16, 27):
            cells.append(("CMC", f"{column}{row}"))
    for row in range(3, 4):
        for col in ("O", "P", "Q", "R", "S"):
            cells.append(("Calibración", f"{col}{row}"))
    cells.append(("kU(E)", "X8"))
    cells.append(("kU(E)", "X12"))
    return cells


def build_script(
    workbook_path: Path,
    output_path: Path,
    writes: list[CellWrite],
    reads: list[tuple[str, str]],
) -> str:
    """Genera el AppleScript completo del caso."""
    lines: list[str] = [
        # Coercion segura: una celda vacia o con error no debe romper la
        # lectura; se registra como cadena vacia o como el texto del error.
        "on asText(cellValue)",
        '    if cellValue is missing value then return ""',
        "    try",
        "        return cellValue as text",
        "    on error",
        '        return "::ilegible::"',
        "    end try",
        "end asText",
        f'set outputFile to POSIX file "{output_path}"',
        # Dentro del bloque `tell Excel`, `tab` queda sombreado por el objeto
        # tab de las hojas: se fija el separador antes de entrar.
        "set tabChar to tab",
        'set collected to ""',
        'tell application "Microsoft Excel"',
        f'    set wb to open workbook workbook file name POSIX file "{workbook_path}"',
    ]
    for sheet, ref in CLEAR_RANGES:
        lines.append(f'    set value of range "{ref}" of worksheet "{sheet}" of wb to ""')
    for write in writes:
        lines.append(
            f'    set value of range "{write.cell}" of worksheet "{write.sheet}" of wb '
            f"to {_applescript_literal(write.value)}"
        )
    lines.append("    calculate")
    for sheet, ref in reads:
        # El valor de un rango vertical llega como lista; el de una celda,
        # como escalar. Ambos se serializan fila a fila.
        lines.extend(
            [
                "    try",
                f'        set theValue to value of range "{ref}" of worksheet "{sheet}" of wb',
                "    on error",
                # Una celda con error (#N/A, #VALUE!...) hace fallar la
                # lectura del rango: se registra como error y se continua.
                '        set theValue to "::error_celda::"',
                "    end try",
            ]
        )
        start = ref.partition(":")[0]
        column = start.rstrip("0123456789")
        first_row = int(start[len(column) :])
        lines.extend(
            [
                "    if class of theValue is list then",
                f"        set rowIndex to {first_row}",
                "        repeat with rowValue in theValue",
                "            if class of rowValue is list then",
                "                set cellValue to item 1 of rowValue",
                "            else",
                "                set cellValue to contents of rowValue",
                "            end if",
                "            set cellText to my asText(cellValue)",
                (
                    f'            set collected to collected & "{sheet}!{column}"'
                    " & rowIndex & tabChar & cellText & linefeed"
                ),
                "            set rowIndex to rowIndex + 1",
                "        end repeat",
                "    else",
                "        set cellText to my asText(theValue)",
                (
                    f'        set collected to collected & "{sheet}!{start}"'
                    " & tabChar & cellText & linefeed"
                ),
                "    end if",
            ]
        )
    # Pase de precision completa: hoja temporal con =TEXT(celda, formato de
    # 17 cifras). El libro se cierra sin guardar, asi que la hoja no persiste.
    lines.append("    set precisionSheet to make new worksheet at end of wb")
    for index, (sheet, cell) in enumerate(precision_cells(), start=1):
        # El codigo de formato de TEXT depende de la configuracion regional:
        # se generan las dos variantes (decimal punto y decimal coma) y el
        # lector usa la que parsee limpia.
        dot = f"=TEXT('{sheet}'!{cell},\"0.0000000000000000E+000\")".replace('"', '\\"')
        comma = f"=TEXT('{sheet}'!{cell},\"0,0000000000000000E+000\")".replace('"', '\\"')
        lines.append(f'    set formula of range "A{index}" of precisionSheet to "{dot}"')
        lines.append(f'    set formula of range "B{index}" of precisionSheet to "{comma}"')
    lines.append("    calculate")
    for index, (sheet, cell) in enumerate(precision_cells(), start=1):
        for column in ("A", "B"):
            lines.extend(
                [
                    "    try",
                    (
                        f"        set precisionValue to value of range "
                        f'"{column}{index}" of precisionSheet'
                    ),
                    "    on error",
                    '        set precisionValue to "::error_celda::"',
                    "    end try",
                    (
                        f'    set collected to collected & "::precision{column}::'
                        f'{sheet}!{cell}" & tabChar & my asText(precisionValue) & linefeed'
                    ),
                ]
            )
    lines.extend(
        [
            "    set excelVersion to version",
            "    close wb saving no",
            "end tell",
            'set collected to collected & "::excel_version::" & tabChar & excelVersion & linefeed',
            "set fileRef to open for access outputFile with write permission",
            "set eof of fileRef to 0",
            "write collected to fileRef as «class utf8»",
            "close access fileRef",
        ]
    )
    return "\n".join(lines)


def _parse_precision(text: str) -> str | None:
    """Normaliza la salida de TEXT a notacion cientifica con punto decimal.

    Devuelve None si el texto esta corrompido por la configuracion regional
    (agrupacion de miles) o no es un numero.
    """
    candidate = text.strip()
    if not candidate or candidate.startswith("::"):
        return None
    if candidate.count(",") == 1 and "." not in candidate:
        candidate = candidate.replace(",", ".")
    if candidate.count(".") > 1 or "," in candidate:
        return None
    try:
        float(candidate)
    except ValueError:
        return None
    return candidate


def recalculate_case(case_path: Path, source: Path, workdir: Path) -> dict[str, Any]:
    """Recalcula un caso en Microsoft Excel y devuelve los valores esperados."""
    digest = hashlib.sha256(source.read_bytes()).hexdigest()
    if digest != SOURCE_SHA256:
        raise RuntimeError(f"el hash del libro original no coincide: {digest} != {SOURCE_SHA256}")

    case = json.loads(case_path.read_text())
    export = case["export"]
    name = case["caso"]

    # Excel exige rutas absolutas en `POSIX file`.
    workdir = workdir.resolve()
    workdir.mkdir(parents=True, exist_ok=True)
    workbook_copy = workdir / f"{name}.xlsx"
    shutil.copyfile(source, workbook_copy)

    output_path = workdir / f"{name}.tsv"
    script = build_script(workbook_copy, output_path, case_writes(export), case_reads(export))
    script_path = workdir / f"{name}.applescript"
    script_path.write_text(script, encoding="utf-8")

    # El script es generado por este mismo modulo y osascript es parte del
    # sistema: entrada controlada (S603/S607 no aplican a datos de terceros).
    subprocess.run(  # noqa: S603
        ["/usr/bin/osascript", str(script_path)],
        check=True,
        capture_output=True,
        timeout=600,
    )

    expected: dict[str, str] = {}
    precision: dict[str, str] = {}
    excel_version = ""
    for line in output_path.read_text(encoding="utf-8").splitlines():
        key, _, value = line.partition("\t")
        if key == "::excel_version::":
            excel_version = value
        elif key.startswith("::precisionA::") or key.startswith("::precisionB::"):
            variant = key[2:12]
            cell_key = key.split("::", 2)[2]
            parsed = _parse_precision(value)
            if (parsed is not None and cell_key not in precision) or (
                parsed is not None and variant == "precisionA"
            ):
                precision[cell_key] = parsed
        elif key:
            expected[key] = value

    return {
        "schema": "metrocal/excel-reference/1",
        "caso": name,
        "source_sha256": digest,
        "recalculated_at": dt.datetime.now(dt.UTC).isoformat(),
        "excel_version": excel_version,
        "statement": (
            "Valores recalculados por Microsoft Excel sobre una copia del "
            "libro original con las entradas del caso. Constituyen el "
            "resultado esperado del contraste; su interpretacion metrologica "
            "corresponde a Metrocal."
        ),
        "expected": expected,
        "expected_full_precision": precision,
    }
