"""Importacion de los artefactos de ingenieria inversa a una configuracion
ejecutable del motor.

Produce un documento que la API de Go puede cargar. Es **reproducible e
idempotente**: la misma entrada produce la misma salida, y los identificadores
tecnicos son estables, de modo que reimportar no duplica variables ni pisa los
nombres semanticos que el metrologo haya asignado.

Lo que no hace, deliberadamente:

- No inventa el significado de una variable. Si no esta confirmado, le asigna
  un identificador tecnico y registra su celda de origen.
- No sustituye una formula no traducible por una constante. La variable queda
  marcada como pendiente, con el motivo y la formula original conservada.
"""

from __future__ import annotations

import json
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

from metrocal_re.pipeline.translate_dsl import technical_id, translate_formula


@dataclass
class ImportedVariable:
    """Variable lista para la API de Go."""

    key: str
    role: str
    data_type: str
    formula: str | None
    required: bool
    pending_approval: bool
    description: str
    provenance: dict[str, str]
    display_order: int
    technical_id: str

    def to_payload(self) -> dict[str, Any]:
        """Cuerpo de la peticion `PUT /v1/versions/{id}/variables`."""
        payload: dict[str, Any] = {
            "key": self.key,
            "technical_id": self.technical_id,
            "role": self.role,
            "data_type": self.data_type,
            "required": self.required,
            "pending_approval": self.pending_approval,
            "description": self.description,
            "provenance": self.provenance,
            "display_order": self.display_order,
        }
        if self.formula is not None:
            payload["formula"] = self.formula
        return payload


@dataclass
class ImportReport:
    """Resultado de la importacion."""

    variables: list[ImportedVariable] = field(default_factory=list)
    #: Celdas cuya formula no se pudo traducir, con el motivo.
    blocked: list[dict[str, Any]] = field(default_factory=list)
    scope: dict[str, Any] = field(default_factory=dict)

    @property
    def counts(self) -> dict[str, int]:
        """Resumen numerico."""
        by_role: dict[str, int] = {}
        for variable in self.variables:
            by_role[variable.role] = by_role.get(variable.role, 0) + 1
        return {
            "variables": len(self.variables),
            **by_role,
            "blocked_formulas": len(self.blocked),
        }

    def to_dict(self) -> dict[str, Any]:
        """Documento serializable."""
        return {
            "schema": "metrocal/method-import/1",
            "statement": (
                "Configuracion derivada de ingenieria inversa. Los nombres son "
                "identificadores tecnicos, no significados metrologicos "
                "confirmados. NO es un metodo aprobado."
            ),
            "scope": self.scope,
            "counts": self.counts,
            "variables": [v.to_payload() for v in self.variables],
            "blocked": self.blocked,
        }


def _in_scope(sheet: str, cell: str, sheets: set[str], rows: tuple[int, int] | None) -> bool:
    """Indica si una celda entra en el alcance pedido."""
    if sheet not in sheets:
        return False
    if rows is None:
        return True
    digits = "".join(character for character in cell if character.isdigit())
    if not digits:
        return False
    return rows[0] <= int(digits) <= rows[1]


def import_method(
    expanded_path: Path,
    *,
    sheets: set[str],
    rows: tuple[int, int] | None = None,
    limit: int = 400,
) -> ImportReport:
    """Construye la configuracion a partir de `expanded-formulas.json`.

    Args:
        expanded_path: artefacto de la fase 1 con las formulas expandidas.
        sheets: hojas incluidas en el alcance.
        rows: rango de filas, inclusivo, o `None` para todas.
        limit: numero maximo de variables. El libro tiene 9 264 celdas con
            formula; importarlas todas haria el configurador inmanejable y
            superaria los limites de ejecucion del motor.

    Raises:
        FileNotFoundError: si el artefacto no existe.
    """
    if not expanded_path.is_file():
        raise FileNotFoundError(f"no existe el artefacto: {expanded_path}")

    document = json.loads(expanded_path.read_text(encoding="utf-8"))
    formulas = [
        item
        for item in document["formulas"]
        if _in_scope(item["sheet"], item["cell"], sheets, rows)
    ][:limit]

    report = ImportReport(
        scope={
            "sheets": sorted(sheets),
            "rows": list(rows) if rows else None,
            "limit": limit,
            "source_workbook": document.get("source_workbook"),
            "source_sha256": document.get("source_sha256"),
            "formulas_in_scope": len(formulas),
            "formulas_in_workbook": document.get("counts", {}).get("total"),
        }
    )

    # Identificadores de las celdas con formula dentro del alcance.
    known = {technical_id(item["sheet"], item["cell"]) for item in formulas}

    # Primera pasada: traducir y recoger las dependencias externas, que seran
    # las entradas del metodo.
    translations: list[tuple[dict[str, Any], Any]] = []
    inputs: dict[str, dict[str, str]] = {}
    for item in formulas:
        translation = translate_formula(item["expanded"], item["sheet"], known)
        translations.append((item, translation))

    # Los nombres definidos del libro son variables con nombre propio: se
    # declaran como entradas para que el motor pueda resolverlas. Su valor lo
    # aportara la captura o una constante, segun confirme el metrologo.
    defined_names: dict[str, str] = {}
    for _, translation in translations:
        for dependency in translation.dependencies:
            if not dependency.startswith("c_"):
                defined_names[dependency] = "nombre definido del libro original"

    # Las referencias bloqueadas por estar fuera del alcance se convierten en
    # entradas: el tecnico las capturara o se mapearan mas adelante.
    for item, translation in translations:
        for blocker in translation.blockers:
            if "fuera del alcance" not in blocker:
                continue
            raw = blocker.rsplit(": ", 1)[-1]
            sheet = item["sheet"]
            cell = raw
            if "!" in raw:
                sheet, cell = raw.rsplit("!", 1)
                sheet = sheet.strip("'")
            identifier = technical_id(sheet, cell.replace("$", ""))
            inputs.setdefault(identifier, {"sheet": sheet, "cell": cell.replace("$", "")})

    # Segunda pasada: con las entradas ya declaradas, las formulas que solo
    # estaban bloqueadas por referenciar fuera del alcance si se traducen.
    known |= set(inputs)
    translations = [
        (item, translate_formula(item["expanded"], item["sheet"], known))
        for item, _ in translations
    ]

    order = 0
    for name, note in sorted(defined_names.items()):
        order += 1
        report.variables.append(
            ImportedVariable(
                key=name,
                role="input",
                data_type="number" if name.startswith("punto") else "text",
                formula=None,
                required=False,
                pending_approval=True,
                description=f"{note}; significado pendiente de confirmacion.",
                provenance={"sheet": "(nombre definido)", "cell": name},
                display_order=order,
                technical_id=name,
            )
        )

    for identifier, origin in sorted(inputs.items()):
        order += 1
        report.variables.append(
            ImportedVariable(
                key=identifier,
                role="input",
                data_type="number",
                formula=None,
                required=False,
                pending_approval=True,
                description=(
                    "Entrada candidata: celda sin formula referenciada desde el "
                    "alcance importado. Significado pendiente de confirmacion."
                ),
                provenance={"sheet": origin["sheet"], "cell": origin["cell"]},
                display_order=order,
                technical_id=identifier,
            )
        )

    for item, translation in translations:
        order += 1
        identifier = technical_id(item["sheet"], item["cell"])
        origin = {
            "sheet": item["sheet"],
            "cell": item["cell"],
            "note": item["expanded"][:900],
        }
        if translation.translated:
            report.variables.append(
                ImportedVariable(
                    key=identifier,
                    role="intermediate",
                    data_type="number",
                    formula=translation.expression,
                    required=True,
                    # Ninguna regla esta aprobada: todo entra como provisional.
                    pending_approval=True,
                    description="Formula importada; significado sin confirmar.",
                    provenance=origin,
                    display_order=order,
                    technical_id=identifier,
                )
            )
        else:
            report.blocked.append(
                {
                    "sheet": item["sheet"],
                    "cell": item["cell"],
                    "formula": item["expanded"],
                    "reasons": translation.blockers,
                }
            )

    return report
