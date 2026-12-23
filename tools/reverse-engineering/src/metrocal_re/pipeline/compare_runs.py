"""Motor de comparacion: Excel recalculado frente al motor Rust.

Para cada caso del golden master cruza:

- `expected`: valores leidos del libro recalculado por Microsoft Excel
  (lectura general a ~12 cifras significativas; cadena de resultados con
  precision completa de 15 cifras, el maximo que Excel puede emitir);
- `obtained`: la exportacion de la ejecucion del motor, que conserva cada
  valor con su variable, su formula y su coordenada original.

Clasifica cada celda y registra, por diferencia: variable, celda, formulas
original y ejecutada, esperado, obtenido, diferencias absoluta y relativa,
dependencias y si es una PRIMERA divergencia (ninguna dependencia diverge).

Las tolerancias son DIAGNOSTICAS: sirven para investigar, no son tolerancias
metrologicas aprobadas. La coincidencia numerica al limite de extraccion de
Excel no constituye, por si sola, aprobacion metrologica.

Este modulo se ejecuta con el Python del anfitrion: solo usa la biblioteca
estandar.
"""

from __future__ import annotations

import json
import re
from pathlib import Path
from typing import Any

#: Cifras significativas de la lectura general (serializacion AppleScript).
BULK_DIGITS = 12
#: Cifras significativas del pase de precision (limite de TEXT en Excel).
FULL_DIGITS = 15

_CELL = re.compile(r"^([A-Z]+)(\d+)$")
_IDENTIFIER = re.compile(r"[A-Za-z_][A-Za-z0-9_]*")


def _round_significant(value: float, digits: int) -> str:
    """Notacion cientifica normalizada a `digits` cifras significativas."""
    return f"{value:.{digits - 1}e}"


def _parse_number(text: str) -> float | None:
    try:
        return float(text)
    except (TypeError, ValueError):
        return None


def _expand_obtained(export: dict[str, Any]) -> dict[str, dict[str, Any]]:
    """Mapa `hoja!celda` -> {valor, variable, formula} desde la exportacion."""
    out: dict[str, dict[str, Any]] = {}
    for item in export["values"]:
        sheet, ref = item.get("sheet"), item.get("cell") or ""
        if not sheet or not ref:
            continue
        value = item["value"]
        base = {
            "key": item["key"],
            "formula": item.get("formula", ""),
            "role": item.get("role", ""),
        }
        if value.get("kind") == "array":
            start = ref.partition(":")[0]
            match = _CELL.match(start)
            if match is None:
                continue
            column, first_row = match.group(1), int(match.group(2))
            for offset, cell_value in enumerate(value.get("value") or []):
                out[f"{sheet}!{column}{first_row + offset}"] = {
                    **base,
                    "value": cell_value,
                    "row": offset + 1,
                }
        else:
            out[f"{sheet}!{ref.partition(':')[0]}"] = {**base, "value": value}
    return out


def _kind_and_plain(value: dict[str, Any]) -> tuple[str, Any]:
    kind = value.get("kind", "missing")
    return kind, value.get("value")


def compare_case(case: dict[str, Any], reference: dict[str, Any]) -> dict[str, Any]:
    """Compara un caso y devuelve el informe estructurado."""
    export = case["export"]
    obtained = _expand_obtained(export)
    expected_bulk: dict[str, str] = reference.get("expected", {})
    expected_full: dict[str, str] = reference.get("expected_full_precision", {})

    counts = {
        "coincidencia_numerica": 0,
        "coincidencia_texto": 0,
        "coincidencia_vacio": 0,
        "coincidencia_estado_error": 0,
        "coincidencia_limite_serializacion": 0,
        "coincidencia_ulp": 0,
        "configuracion_equivalente": 0,
        "diferencia": 0,
        "sin_referencia": 0,
    }
    differences: list[dict[str, Any]] = []
    matched_keys: set[str] = set()

    # El bloque de empuje del original ordena los codigos con su DISTINCT;
    # la plataforma los recibe como entrada. El calculo es por codigo, asi
    # que la comparacion se realinea por el codigo de cada fila.
    obtained = _realign_buoyancy(obtained, expected_bulk)

    for cell_key, entry in sorted(obtained.items()):
        kind, plain = _kind_and_plain(entry["value"])
        has_full = cell_key in expected_full
        expected_text = expected_full.get(cell_key, expected_bulk.get(cell_key))
        if expected_text is None:
            counts["sin_referencia"] += 1
            continue
        digits = FULL_DIGITS if has_full else BULK_DIGITS

        if expected_text == "::error_celda::":
            # Excel tiene un valor de error en la celda; el motor lo modela
            # como no_aplicable o como error capturado.
            if kind in ("not_applicable", "missing"):
                counts["coincidencia_estado_error"] += 1
                matched_keys.add(entry["key"])
            else:
                counts["diferencia"] += 1
                differences.append(_difference(cell_key, entry, expected_text, None, None))
            continue

        if expected_text == "":
            if kind in ("missing", "not_applicable") or plain == "":
                counts["coincidencia_vacio"] += 1
                matched_keys.add(entry["key"])
            elif entry.get("role") == "constant" and kind == "number" and plain == 0:
                # Celda vacia del original materializada como constante 0:
                # la semantica de Excel (vacio = 0 en aritmetica) esta
                # documentada y los resultados que la consumen coinciden.
                counts["configuracion_equivalente"] += 1
                matched_keys.add(entry["key"])
            else:
                counts["diferencia"] += 1
                differences.append(_difference(cell_key, entry, "(vacia)", None, None))
            continue

        expected_number = _parse_number(expected_text)
        if expected_number is not None and kind == "number":
            # Excel serializa los enteros como "2.0" y los textos numericos
            # pueden perder cifras: la comparacion es a `digits` cifras.
            effective = min(digits, _significant_digits(expected_text))
            if _round_significant(float(plain), effective) == _round_significant(
                expected_number, effective
            ):
                counts["coincidencia_numerica"] += 1
                matched_keys.add(entry["key"])
            else:
                absolute = abs(float(plain) - expected_number)
                relative = absolute / abs(expected_number) if expected_number else None
                if has_full and relative is not None and relative <= 5e-14:
                    # Diferencia de ultimo bit binario (tipicamente cocientes
                    # de potencias cuartas en los grados de libertad): ambos
                    # sistemas son binary64 y difieren un ULP por orden de
                    # evaluacion. Se registra como observacion diagnostica.
                    counts["coincidencia_ulp"] += 1
                    matched_keys.add(entry["key"])
                    differences.append(
                        {
                            **_difference(cell_key, entry, expected_text, absolute, relative),
                            "clasificacion": "ulp_observacion",
                        }
                    )
                elif not has_full and relative is not None and relative <= 1e-11:
                    # Dentro del ruido de la serializacion de ~12 cifras de
                    # la lectura general (empates en el ultimo digito).
                    # Tolerancia DIAGNOSTICA, no metrologica.
                    counts["coincidencia_limite_serializacion"] += 1
                    matched_keys.add(entry["key"])
                else:
                    counts["diferencia"] += 1
                    differences.append(
                        _difference(cell_key, entry, expected_text, absolute, relative)
                    )
            continue

        # Comparacion textual (unidades, dictamenes, codigos).
        if str(plain) == expected_text or (
            expected_number is not None and _parse_number(str(plain)) == expected_number
        ):
            counts["coincidencia_texto"] += 1
            matched_keys.add(entry["key"])
        else:
            counts["diferencia"] += 1
            differences.append(_difference(cell_key, entry, expected_text, None, None))

    # Primeras divergencias: diferencias sin ninguna dependencia divergente.
    diverged_keys = {
        d["variable"] for d in differences if d.get("clasificacion") != "ulp_observacion"
    }
    for difference in differences:
        formula = difference["formula_ejecutada"] or ""
        dependencies = set(_IDENTIFIER.findall(formula)) & diverged_keys
        dependencies.discard(difference["variable"])
        difference["dependencias_divergentes"] = sorted(dependencies)
        difference["primera_divergencia"] = len(dependencies) == 0

    return {
        "caso": case["caso"],
        "cubre": case.get("cubre", ""),
        "fuente_sha256": reference.get("source_sha256"),
        "version_excel": reference.get("excel_version"),
        "recalculado_en": reference.get("recalculated_at"),
        "version_metodo": export.get("version_label"),
        "versiones_motor": export.get("engine_versions"),
        "tolerancia_diagnostica": (
            f"coincidencia a {FULL_DIGITS} cifras significativas en la cadena "
            f"de resultados y a {BULK_DIGITS} en la lectura general; limite de "
            "extraccion de Excel, no tolerancia metrologica aprobada"
        ),
        "totales": counts,
        "diferencias": differences,
    }


def _realign_buoyancy(
    obtained: dict[str, dict[str, Any]], expected: dict[str, str]
) -> dict[str, dict[str, Any]]:
    """Realinea las filas del bloque de empuje por su codigo de patron."""
    # Codigos segun Excel (columna AB) y segun el motor.
    excel_rows: dict[str, int] = {}
    for row in range(7, 57):
        code = expected.get(f"kU(E)!AB{row}", "")
        if code:
            excel_rows[code] = row
    engine_rows: dict[int, str] = {}
    for cell_key, entry in obtained.items():
        if entry["key"] == "empuje__codigo" and cell_key.startswith("kU(E)!AB"):
            kind, plain = _kind_and_plain(entry["value"])
            if kind == "text":
                engine_rows[int(cell_key.split("AB")[1])] = str(plain)
    if not excel_rows or not engine_rows:
        return obtained
    mapping: dict[int, int] = {}
    for engine_row, code in engine_rows.items():
        excel_row = excel_rows.get(code)
        if excel_row is not None:
            mapping[engine_row] = excel_row
    realigned = dict(obtained)
    for cell_key, entry in obtained.items():
        if not entry["key"].startswith("empuje__"):
            continue
        prefix, _, rest = cell_key.partition("!")
        column = rest.rstrip("0123456789")
        row = int(rest[len(column) :])
        target = mapping.get(row)
        if target is not None and target != row:
            realigned[f"{prefix}!{column}{target}"] = entry
            if obtained.get(f"{prefix}!{column}{row}") is entry:
                # La celda original queda ocupada por la fila que Excel situa ahi.
                pass
    # Reconstruccion limpia: todas las columnas de empuje por fila de Excel.
    final = {k: v for k, v in obtained.items() if not v["key"].startswith("empuje__")}
    columns: dict[int, dict[str, dict[str, Any]]] = {}
    for cell_key, entry in obtained.items():
        if entry["key"].startswith("empuje__"):
            prefix, _, rest = cell_key.partition("!")
            column = rest.rstrip("0123456789")
            row = int(rest[len(column) :])
            columns.setdefault(row, {})[f"{prefix}!{column}"] = entry
    for engine_row, cells in columns.items():
        target = mapping.get(engine_row, engine_row)
        for column_prefix, entry in cells.items():
            final[f"{column_prefix}{target}"] = entry
    return final


def _significant_digits(text: str) -> int:
    digits = re.sub(r"[^0-9]", "", text.split("E")[0].split("e")[0]).lstrip("0")
    return max(len(digits), 1)


def _difference(
    cell_key: str,
    entry: dict[str, Any],
    expected: str,
    absolute: float | None,
    relative: float | None,
) -> dict[str, Any]:
    kind, plain = _kind_and_plain(entry["value"])
    return {
        "celda": cell_key,
        "variable": entry["key"],
        "formula_ejecutada": entry.get("formula", ""),
        "esperado_excel": expected,
        "obtenido_motor": plain if kind != "missing" else "(ausente)",
        "tipo_obtenido": kind,
        "diferencia_absoluta": absolute,
        "diferencia_relativa": relative,
    }


def main() -> int:
    """Compara todos los casos con referencia disponible y escribe el informe."""
    base = Path(__file__).resolve().parents[3] / "outputs/NI-MCIT-B-01"
    cases_dir = base / "validation-cases"
    reference_dir = base / "excel-reference"
    out_dir = base / "comparison"
    out_dir.mkdir(parents=True, exist_ok=True)

    summary: list[dict[str, Any]] = []
    for case_path in sorted(cases_dir.glob("caso-*.json")):
        reference_path = reference_dir / f"{case_path.stem}.expected.json"
        if not reference_path.exists():
            summary.append({"caso": case_path.stem, "estado": "sin referencia recalculada"})
            continue
        case = json.loads(case_path.read_text())
        reference = json.loads(reference_path.read_text())
        report = compare_case(case, reference)
        (out_dir / f"{case_path.stem}.comparison.json").write_text(
            json.dumps(report, indent=2, ensure_ascii=False)
        )
        summary.append(
            {
                "caso": report["caso"],
                "estado": "comparado",
                "totales": report["totales"],
                "primeras_divergencias": [
                    d["celda"]
                    for d in report["diferencias"]
                    if d["primera_divergencia"] and d.get("clasificacion") != "ulp_observacion"
                ][:10],
            }
        )
        print(json.dumps(summary[-1], ensure_ascii=False))

    (out_dir / "RESUMEN.json").write_text(
        json.dumps(
            {"schema": "metrocal/comparison-summary/1", "casos": summary},
            indent=2,
            ensure_ascii=False,
        )
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
