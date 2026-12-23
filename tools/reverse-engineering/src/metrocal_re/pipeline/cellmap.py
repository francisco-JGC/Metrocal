"""Mapa de celdas de entrada y de salida del libro NI-MCIT-B-01.

**Procedencia:** derivado del servicio `NI_MCIT_B_01Service` que Metrocal
ejecuta en produccion (`generateCertificateData` y `getCertificateResult`).
Es, por tanto, el mapa **real** en uso, no una inferencia de este analisis.

Cada posicion queda aqui como dato, no repartida por el codigo, para que un
cambio del libro se corrija en un solo sitio y quede versionado.
"""

from __future__ import annotations

from dataclasses import dataclass

#: Hoja de resultados segun la unidad del instrumento.
#: Procede de `sheetByUnit` en el servicio de produccion.
RESULT_SHEET_BY_UNIT: dict[str, str] = {
    "kg": "+ONA_lb&kg",
    "lb": "+ONA_kg&lb",
    "g": "+ONA_kg",
}

#: Columna donde empieza la composicion de masas de cada punto de linealidad.
#: Los puntos ocupan bloques de siete columnas a partir de `M`.
POINT_COMPOSITION_COLUMN: dict[int, str] = {
    1: "M",
    2: "T",
    3: "AA",
    4: "AH",
    5: "AO",
    6: "AV",
    7: "BC",
    8: "BJ",
    9: "BQ",
    10: "BX",
}

#: Primera fila de la composicion de masas dentro de cada bloque.
POINT_COMPOSITION_FIRST_ROW = 5

#: Filas de la tabla de linealidad: el punto `n` escribe en la fila 23 + n.
LINEARITY_FIRST_ROW = 24
LINEARITY_INDICATION_COLUMN = "D"
LINEARITY_NO_LOAD_COLUMN = "E"

#: Repetibilidad: cinco espacios a partir de la fila 40.
REPEATABILITY_POINT_CELL = "C37"
REPEATABILITY_FIRST_ROW = 40
REPEATABILITY_INDICATION_COLUMN = "E"
REPEATABILITY_NO_LOAD_COLUMN = "F"

#: Excentricidad: centro y cuatro posiciones a partir de la fila 51.
ECCENTRICITY_POINT_CELL = "C48"
ECCENTRICITY_FIRST_ROW = 51
ECCENTRICITY_INDICATION_COLUMN = "E"
ECCENTRICITY_NO_LOAD_COLUMN = "F"


@dataclass(frozen=True, slots=True)
class InputCell:
    """Una celda de entrada del libro."""

    sheet: str
    cell: str
    field: str
    description: str


#: Entradas de valor unico. Las tablas repetibles se tratan aparte.
SCALAR_INPUTS: tuple[InputCell, ...] = (
    InputCell("General", "F7", "equipment.device", "Instrumento calibrado"),
    InputCell("General", "F8", "equipment.maker", "Fabricante"),
    InputCell("General", "F9", "equipment.model", "Modelo"),
    InputCell("General", "F10", "equipment.serial_number", "Numero de serie"),
    InputCell("General", "F14", "equipment.resolution_label", "Resolucion con unidad"),
    InputCell("General", "I3", "calibration_location", "Lugar de calibracion"),
    InputCell("General", "I4", "environment.equipment_used", "Higrotermometro usado"),
    InputCell("General", "I6", "environment.temperature_initial", "Temperatura inicial"),
    InputCell("General", "I7", "environment.temperature_final", "Temperatura final"),
    InputCell("General", "I11", "environment.humidity_initial", "Humedad relativa inicial"),
    InputCell("General", "I12", "environment.humidity_final", "Humedad relativa final"),
    InputCell("General", "I16", "environment.pressure_initial", "Presion inicial"),
    InputCell("General", "I17", "environment.pressure_final", "Presion final"),
    InputCell("Calibración", "C15", "equipment.unit", "Unidad de la escala"),
    InputCell("Calibración", "C16", "equipment.resolution", "Resolucion dT"),
)


@dataclass(frozen=True, slots=True)
class ResultColumns:
    """Columnas de la tabla de resultados del certificado."""

    reference_mass: str = "B"
    equipment_indication: str = "D"
    error: str = "F"
    repeatability: str = "H"
    maximum_eccentricity: str = "J"
    expanded_uncertainty: str = "L"


RESULT_COLUMNS = ResultColumns()

#: Primera fila de la tabla principal de resultados.
RESULT_FIRST_ROW = 30
#: Primera fila de la segunda tabla, cuando el perfil la publica.
RESULT_SECOND_TABLE_FIRST_ROW = 45
#: Solo las dos primeras filas publican repetibilidad y excentricidad maxima.
ROWS_WITH_REPEATABILITY = 2

#: Condiciones ambientales publicadas, en la hoja de resultados.
ENVIRONMENT_CELLS: dict[str, tuple[str, str]] = {
    "temperature": ("D64", "F64"),
    "pressure": ("J64", "L64"),
    "humidity": ("D65", "F65"),
}

#: Tabla CMC: trece filas a partir de la 16.
CMC_SHEET = "CMC"
CMC_FIRST_ROW = 16
CMC_ROWS = 13
CMC_COLUMNS: dict[str, str] = {
    "cmc_point": "I",
    "cmc_pref": "J",
    "uncertainty_cmc": "K",
    "cmc": "L",
    "min_cmc": "M",
}


def result_sheet_for(unit: str) -> str:
    """Hoja de resultados correspondiente a una unidad.

    Raises:
        KeyError: si la unidad no esta soportada por el libro.
    """
    try:
        return RESULT_SHEET_BY_UNIT[unit]
    except KeyError as error:
        supported = ", ".join(sorted(RESULT_SHEET_BY_UNIT))
        raise KeyError(
            f"unidad no soportada: {unit!r}. El libro solo publica {supported}"
        ) from error
