"""Tuberia de calibracion: mapa de celdas, escritura y lectura."""

from __future__ import annotations

import json
from itertools import pairwise
from pathlib import Path

import pytest
from openpyxl import Workbook, load_workbook

from conftest import REAL_SOURCES, requires_real_sources
from metrocal_re.pipeline import cellmap
from metrocal_re.pipeline.case import CalibrationCase
from metrocal_re.pipeline.fill import TemplateMismatchError, fill

SHA_REAL = "e01ea0334e9f3daf76868e552e44acf5589aa0217c998af0b9f0032fd0f76a18"


def test_result_sheet_depends_on_the_unit() -> None:
    assert cellmap.result_sheet_for("g") == "+ONA_kg"
    assert cellmap.result_sheet_for("kg") == "+ONA_lb&kg"
    assert cellmap.result_sheet_for("lb") == "+ONA_kg&lb"


def test_an_unsupported_unit_is_rejected_not_guessed() -> None:
    with pytest.raises(KeyError, match="no soportada"):
        cellmap.result_sheet_for("oz")


def test_point_composition_columns_advance_in_blocks_of_seven() -> None:
    # Cada punto ocupa siete columnas: Punto n, mN, mc, u(dmc), u(dmD),
    # u(dmB), u(dmconv). El mapa debe reflejarlo.
    from openpyxl.utils import column_index_from_string as index

    columns = [cellmap.POINT_COMPOSITION_COLUMN[p] for p in range(1, 11)]
    deltas = {index(b) - index(a) for a, b in pairwise(columns)}
    assert deltas == {7}


@pytest.fixture
def fake_template(tmp_path: Path) -> Path:
    """Libro minimo con las hojas que la escritura necesita."""
    book = Workbook()
    book.active.title = "General"
    book.create_sheet("Calibración")
    path = tmp_path / "plantilla.xlsx"
    book.save(path)
    return path


@pytest.fixture
def simple_case() -> CalibrationCase:
    from metrocal_re.pipeline.case import Environment, Equipment, LinearityPoint, SeriesPoint

    return CalibrationCase(
        case_id="PRUEBA",
        calibration_location="laboratorio",
        equipment=Equipment("Balanza", "Marca", "Modelo", "SN1", "g", 0.1),
        environment=Environment("NI-MCPPT-06", 20.0, 21.0, 50.0, 52.0, 1000.0, 1001.0),
        linearity=[LinearityPoint(1, 100.1, 0.0, ["COD-A", "COD-B"])],
        repeatability=[SeriesPoint(100.1, 0.0), SeriesPoint(100.2, 0.0)],
        eccentricity=[SeriesPoint(100.1, 0.0)],
    )


def test_the_template_is_never_modified(
    fake_template: Path, simple_case: CalibrationCase, tmp_path: Path
) -> None:
    before = fake_template.read_bytes()
    fill(fake_template, tmp_path / "salida.xlsx", simple_case)
    assert fake_template.read_bytes() == before


def test_inputs_land_on_the_mapped_cells(
    fake_template: Path, simple_case: CalibrationCase, tmp_path: Path
) -> None:
    destination = tmp_path / "salida.xlsx"
    fill(fake_template, destination, simple_case)
    book = load_workbook(destination)

    assert book["General"]["F7"].value == "Balanza"
    assert book["General"]["I4"].value == "NI-MCPPT-06"
    assert book["Calibración"]["C15"].value == "g"
    # Punto 1 de linealidad: fila 24, columnas D y E.
    assert book["Calibración"]["D24"].value == 100.1
    assert book["Calibración"]["E24"].value == 0.0
    # Composicion de masas del punto 1: columna M a partir de la fila 5.
    assert book["Calibración"]["M5"].value == "COD-A"
    assert book["Calibración"]["M6"].value == "COD-B"
    # Repetibilidad a partir de la fila 40.
    assert book["Calibración"]["E40"].value == 100.1
    assert book["Calibración"]["E41"].value == 100.2
    # Excentricidad a partir de la fila 51.
    assert book["Calibración"]["E51"].value == 100.1


def test_a_changed_template_is_refused(
    fake_template: Path, simple_case: CalibrationCase, tmp_path: Path
) -> None:
    # Si el libro cambia, el mapa de celdas puede haber dejado de ser valido.
    with pytest.raises(TemplateMismatchError):
        fill(
            fake_template,
            tmp_path / "salida.xlsx",
            simple_case,
            expected_sha256="0" * 64,
        )


def test_points_outside_the_supported_range_are_reported(
    fake_template: Path, simple_case: CalibrationCase, tmp_path: Path
) -> None:
    from metrocal_re.pipeline.case import LinearityPoint

    simple_case.linearity.append(LinearityPoint(11, 1.0, 0.0, []))
    report = fill(fake_template, tmp_path / "salida.xlsx", simple_case)
    assert any("fuera del rango" in w for w in report.warnings)


def test_a_synthetic_case_is_flagged_as_such() -> None:
    case = CalibrationCase.from_json(Path("cases/sintetico-balanza-g.json"))
    assert case.is_synthetic
    assert "NO es una calibracion real" in case.provenance


@requires_real_sources
def test_the_real_template_keeps_its_registered_hash() -> None:
    from metrocal_re.evidence import sha256_of

    workbook = REAL_SOURCES / "ni_mcit_b_01.xlsx"
    if not workbook.is_file():
        pytest.skip("el XLSX original no esta disponible")
    assert sha256_of(workbook) == SHA_REAL


@requires_real_sources
def test_the_pipeline_produces_results_without_cell_errors() -> None:
    """Comprueba el resultado ya calculado, si la tuberia se ha ejecutado."""
    produced = Path("outputs/calibrations/sintetico-balanza-g/resultados.json")
    if not produced.is_file():
        pytest.skip("ejecute scripts/calibrate.sh para generar los resultados")

    payload = json.loads(produced.read_text(encoding="utf-8"))
    results = payload["results"]
    assert results["has_errors"] is False

    def numeric(value: object) -> float | None:
        """Los campos publicados pasan por FIXED y llegan como texto."""
        if isinstance(value, (int, float)):
            return float(value)
        if isinstance(value, str):
            try:
                return float(value.replace(",", ""))
            except ValueError:
                return None
        return None

    # La fila 30 es la de unidades; la 31 el punto cero; luego los medidos.
    measured = [r for r in results["rows"] if numeric(r["reference_mass"]) is not None]
    assert len(measured) >= 4
    for row in measured[1:]:
        assert numeric(row["expanded_uncertainty"]) is not None
