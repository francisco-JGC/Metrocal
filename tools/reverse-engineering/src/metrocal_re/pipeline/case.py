"""Modelo de un caso de calibracion: las entradas que alimentan el libro."""

from __future__ import annotations

import json
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any


@dataclass
class Equipment:
    """Instrumento bajo calibracion."""

    device: str
    maker: str
    model: str
    serial_number: str
    unit: str
    resolution: float
    range_min: float | None = None
    range_max: float | None = None
    code: str | None = None


@dataclass
class Environment:
    """Condiciones ambientales, inicial y final."""

    equipment_used: str
    temperature_initial: float
    temperature_final: float
    humidity_initial: float
    humidity_final: float
    pressure_initial: float
    pressure_final: float


@dataclass
class LinearityPoint:
    """Un punto de la prueba de linealidad."""

    point: int
    indication: float
    no_load_indication: float
    #: Codigos de las pesas patron que componen el punto, en orden.
    mass_composition: list[str] = field(default_factory=list)


@dataclass
class SeriesPoint:
    """Una medicion de repetibilidad o excentricidad."""

    indication: float
    no_load_indication: float


@dataclass
class CalibrationCase:
    """Caso completo de calibracion."""

    case_id: str
    calibration_location: str
    equipment: Equipment
    environment: Environment
    linearity: list[LinearityPoint] = field(default_factory=list)
    repeatability_point: int = 1
    repeatability: list[SeriesPoint] = field(default_factory=list)
    eccentricity_point: int = 1
    eccentricity: list[SeriesPoint] = field(default_factory=list)
    #: Unidad de la segunda tabla del certificado; vacio si no se publica.
    additional_table_unit: str = ""
    #: De donde salen estos datos. Obligatorio para la trazabilidad.
    provenance: str = "sintetico"

    @property
    def is_synthetic(self) -> bool:
        """Indica si el caso es inventado y, por tanto, no es evidencia."""
        return self.provenance.startswith("sintetico")

    @classmethod
    def from_json(cls, path: Path) -> CalibrationCase:
        """Carga un caso desde un archivo JSON.

        Raises:
            FileNotFoundError: si el archivo no existe.
            ValueError: si falta algun bloque obligatorio.
        """
        if not path.is_file():
            raise FileNotFoundError(f"no existe el caso: {path}")
        raw: dict[str, Any] = json.loads(path.read_text(encoding="utf-8"))
        for required in ("case_id", "equipment", "environment"):
            if required not in raw:
                raise ValueError(f"el caso no contiene `{required}`")

        return cls(
            case_id=raw["case_id"],
            calibration_location=raw.get("calibration_location", ""),
            equipment=Equipment(**raw["equipment"]),
            environment=Environment(**raw["environment"]),
            linearity=[LinearityPoint(**p) for p in raw.get("linearity", [])],
            repeatability_point=raw.get("repeatability_point", 1),
            repeatability=[SeriesPoint(**p) for p in raw.get("repeatability", [])],
            eccentricity_point=raw.get("eccentricity_point", 1),
            eccentricity=[SeriesPoint(**p) for p in raw.get("eccentricity", [])],
            additional_table_unit=raw.get("additional_table_unit", ""),
            provenance=raw.get("provenance", "sintetico"),
        )

    def to_dict(self) -> dict[str, Any]:
        """Representacion serializable."""
        return {
            "case_id": self.case_id,
            "provenance": self.provenance,
            "is_synthetic": self.is_synthetic,
            "calibration_location": self.calibration_location,
            "equipment": self.equipment.__dict__,
            "environment": self.environment.__dict__,
            "linearity": [p.__dict__ for p in self.linearity],
            "repeatability_point": self.repeatability_point,
            "repeatability": [p.__dict__ for p in self.repeatability],
            "eccentricity_point": self.eccentricity_point,
            "eccentricity": [p.__dict__ for p in self.eccentricity],
            "additional_table_unit": self.additional_table_unit,
        }
