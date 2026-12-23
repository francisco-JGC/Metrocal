"""Escritura de un caso de calibracion en una copia del libro.

**El original nunca se modifica.** Se trabaja siempre sobre una copia, y la
funcion comprueba el hash del libro de partida antes de escribir: si el
original cambia, el mapa de celdas puede haber dejado de ser valido.
"""

from __future__ import annotations

import shutil
from dataclasses import dataclass, field
from pathlib import Path

from openpyxl import load_workbook

from metrocal_re.evidence import sha256_of
from metrocal_re.pipeline import cellmap
from metrocal_re.pipeline.case import CalibrationCase


class TemplateMismatchError(RuntimeError):
    """El libro de partida no es el esperado."""


@dataclass
class FillReport:
    """Resultado de rellenar el libro."""

    workbook: Path
    template_sha256: str
    cells_written: list[tuple[str, str, object]] = field(default_factory=list)
    warnings: list[str] = field(default_factory=list)

    @property
    def count(self) -> int:
        """Numero de celdas escritas."""
        return len(self.cells_written)


def fill(
    template: Path,
    destination: Path,
    case: CalibrationCase,
    *,
    expected_sha256: str | None = None,
) -> FillReport:
    """Copia la plantilla y escribe en ella las entradas del caso.

    Raises:
        FileNotFoundError: si la plantilla no existe.
        TemplateMismatchError: si el hash no coincide con el esperado.
        KeyError: si la unidad del instrumento no esta soportada.
    """
    if not template.is_file():
        raise FileNotFoundError(f"no existe la plantilla: {template}")

    actual = sha256_of(template)
    if expected_sha256 is not None and actual != expected_sha256:
        raise TemplateMismatchError(
            f"la plantilla no coincide con la registrada: esperado "
            f"{expected_sha256[:16]}..., encontrado {actual[:16]}..."
        )

    # La unidad se valida antes de tocar nada.
    cellmap.result_sheet_for(case.equipment.unit)

    destination.parent.mkdir(parents=True, exist_ok=True)
    shutil.copyfile(template, destination)

    report = FillReport(workbook=destination, template_sha256=actual)
    book = load_workbook(destination)
    try:
        values: dict[str, object] = {
            "equipment.device": case.equipment.device,
            "equipment.maker": case.equipment.maker,
            "equipment.model": case.equipment.model,
            "equipment.serial_number": case.equipment.serial_number,
            "equipment.resolution_label": (f"{case.equipment.resolution} {case.equipment.unit}"),
            "equipment.unit": case.equipment.unit,
            "equipment.resolution": case.equipment.resolution,
            "calibration_location": case.calibration_location,
            "environment.equipment_used": case.environment.equipment_used,
            "environment.temperature_initial": case.environment.temperature_initial,
            "environment.temperature_final": case.environment.temperature_final,
            "environment.humidity_initial": case.environment.humidity_initial,
            "environment.humidity_final": case.environment.humidity_final,
            "environment.pressure_initial": case.environment.pressure_initial,
            "environment.pressure_final": case.environment.pressure_final,
        }

        for entry in cellmap.SCALAR_INPUTS:
            value = values[entry.field]
            book[entry.sheet][entry.cell] = value
            report.cells_written.append((entry.sheet, entry.cell, value))

        calibration = book["Calibración"]

        for point in case.linearity:
            if not 1 <= point.point <= 10:
                report.warnings.append(
                    f"punto de linealidad {point.point} fuera del rango 1-10: omitido"
                )
                continue
            row = cellmap.LINEARITY_FIRST_ROW + point.point - 1
            calibration[f"{cellmap.LINEARITY_INDICATION_COLUMN}{row}"] = point.indication
            calibration[f"{cellmap.LINEARITY_NO_LOAD_COLUMN}{row}"] = point.no_load_indication
            report.cells_written.append(
                ("Calibración", f"{cellmap.LINEARITY_INDICATION_COLUMN}{row}", point.indication)
            )
            report.cells_written.append(
                (
                    "Calibración",
                    f"{cellmap.LINEARITY_NO_LOAD_COLUMN}{row}",
                    point.no_load_indication,
                )
            )

            column = cellmap.POINT_COMPOSITION_COLUMN[point.point]
            for offset, code in enumerate(point.mass_composition):
                mass_row = cellmap.POINT_COMPOSITION_FIRST_ROW + offset
                calibration[f"{column}{mass_row}"] = code
                report.cells_written.append(("Calibración", f"{column}{mass_row}", code))

        if case.repeatability:
            calibration[cellmap.REPEATABILITY_POINT_CELL] = case.repeatability_point
            report.cells_written.append(
                ("Calibración", cellmap.REPEATABILITY_POINT_CELL, case.repeatability_point)
            )
            for offset, measurement in enumerate(case.repeatability):
                row = cellmap.REPEATABILITY_FIRST_ROW + offset
                calibration[f"{cellmap.REPEATABILITY_INDICATION_COLUMN}{row}"] = (
                    measurement.indication
                )
                calibration[f"{cellmap.REPEATABILITY_NO_LOAD_COLUMN}{row}"] = (
                    measurement.no_load_indication
                )
                report.cells_written.append(
                    (
                        "Calibración",
                        f"{cellmap.REPEATABILITY_INDICATION_COLUMN}{row}",
                        measurement.indication,
                    )
                )

        if case.eccentricity:
            calibration[cellmap.ECCENTRICITY_POINT_CELL] = case.eccentricity_point
            report.cells_written.append(
                ("Calibración", cellmap.ECCENTRICITY_POINT_CELL, case.eccentricity_point)
            )
            for offset, measurement in enumerate(case.eccentricity):
                row = cellmap.ECCENTRICITY_FIRST_ROW + offset
                calibration[f"{cellmap.ECCENTRICITY_INDICATION_COLUMN}{row}"] = (
                    measurement.indication
                )
                calibration[f"{cellmap.ECCENTRICITY_NO_LOAD_COLUMN}{row}"] = (
                    measurement.no_load_indication
                )
                report.cells_written.append(
                    (
                        "Calibración",
                        f"{cellmap.ECCENTRICITY_INDICATION_COLUMN}{row}",
                        measurement.indication,
                    )
                )

        book.save(destination)
    finally:
        book.close()

    return report
