"""Generacion de entregables, de extremo a extremo."""

from __future__ import annotations

import json
from pathlib import Path

from conftest import REAL_SOURCES, requires_real_sources
from metrocal_re.reporting.artifacts import generate

#: Entregables exigidos por el encargo.
REQUIRED = [
    "source-manifest.json",
    "workbook-inventory.json",
    "expanded-formulas.json",
    "formula-ast.json",
    "function-catalog.json",
    "dependency-graph.json",
    "variable-catalog.json",
    "semantic-mapping.json",
    "input-schema.json",
    "reference-tables.json",
    "algorithms.json",
    "method-draft.json",
    "certificate-profiles.json",
    "traceability-matrix.csv",
    "inconsistencies.json",
    "unresolved-items.json",
    "regression-cases.json",
]


def test_every_required_artifact_is_produced(synthetic_inventory: Path, tmp_path: Path) -> None:
    output = tmp_path / "out"
    generate(synthetic_inventory.parent, output)

    missing = [name for name in REQUIRED if not (output / name).is_file()]
    assert missing == []
    assert (output / "reports").is_dir()


def test_artifacts_carry_their_provenance(synthetic_inventory: Path, tmp_path: Path) -> None:
    output = tmp_path / "out"
    generate(synthetic_inventory.parent, output)

    payload = json.loads((output / "method-draft.json").read_text(encoding="utf-8"))
    assert payload["source_sha256"] == "0" * 64
    assert payload["source_workbook"] == "sintetico.xlsx"
    assert payload["tool_version"]


def test_the_draft_is_never_marked_as_approved(synthetic_inventory: Path, tmp_path: Path) -> None:
    output = tmp_path / "out"
    generate(synthetic_inventory.parent, output)

    payload = json.loads((output / "method-draft.json").read_text(encoding="utf-8"))
    assert payload["approved"] is False
    assert payload["status"] == "borrador"


def test_the_draft_validates_against_its_schema(synthetic_inventory: Path, tmp_path: Path) -> None:
    jsonschema = __import__("jsonschema")
    output = tmp_path / "out"
    generate(synthetic_inventory.parent, output)

    schema_path = Path(__file__).resolve().parents[1] / "schemas" / "method-draft.schema.json"
    schema = json.loads(schema_path.read_text(encoding="utf-8"))
    draft = json.loads((output / "method-draft.json").read_text(encoding="utf-8"))

    jsonschema.validate(draft, schema)


def test_regression_cases_are_declared_pending_not_fabricated(
    synthetic_inventory: Path, tmp_path: Path
) -> None:
    output = tmp_path / "out"
    generate(synthetic_inventory.parent, output)

    payload = json.loads((output / "regression-cases.json").read_text(encoding="utf-8"))
    assert payload["cases"] == []
    assert payload["status"] == "pendiente_de_aclaracion"


@requires_real_sources
def test_real_workbook_matches_the_declared_inventory(tmp_path: Path) -> None:
    """Sobre las fuentes reales, el recuento debe cuadrar exactamente."""
    result = generate(REAL_SOURCES, tmp_path / "out")

    assert result.metrics["formulas_inventoried"] == result.metrics["formulas_declared"]
    assert result.metrics["formulas_unparsed"] == 0
    assert result.metrics["cyclic_components"] == 0
