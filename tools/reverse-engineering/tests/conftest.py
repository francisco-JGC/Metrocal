"""Fixtures compartidas.

Las pruebas usan un libro sintetico: **nunca** dependen de los archivos
confidenciales de Metrocal, que no se versionan. La prueba de integracion
sobre las fuentes reales se omite automaticamente si no estan presentes.
"""

from __future__ import annotations

import json
from pathlib import Path

import pytest

#: Ruta de las fuentes reales, ausente en una copia limpia del repositorio.
REAL_SOURCES = Path(__file__).resolve().parents[1] / "sources" / "NI-MCIT-B-01"

requires_real_sources = pytest.mark.skipif(
    not (REAL_SOURCES / "inventario_ooxml.json").is_file(),
    reason="las fuentes confidenciales no estan disponibles en este entorno",
)


def _formula(cell: str, text: str | None, **extra: object) -> dict[str, object]:
    return {"cell": cell, "formula": text, "attributes": {}, **extra}


@pytest.fixture
def synthetic_inventory(tmp_path: Path) -> Path:
    """Inventario OOXML minimo pero representativo del piloto."""
    data = {
        "classification": "SINTETICO - solo para pruebas",
        "source": "sintetico.xlsx",
        "sha256": "0" * 64,
        "notes": ["Libro inventado para pruebas; no procede de Metrocal."],
        "defined_names": [
            {"attributes": {"name": "UnidadEscala"}, "definition": "Datos!$C$15"},
        ],
        "tables": [
            {
                "attributes": {"name": "tblPatron", "displayName": "tblPatron", "ref": "A1:C4"},
                "columns": [
                    {"attributes": {"name": "Codigo"}},
                    {"attributes": {"name": "Masa"}},
                    {"attributes": {"name": "mpe"}},
                ],
            }
        ],
        "sheets": [
            {
                "name": "Datos",
                "state": "visible",
                "formulas": [
                    # El ancla de un grupo compartido tambien es de tipo
                    # `shared`: es la unica celda que guarda el texto.
                    _formula(
                        "D2",
                        "B2-C2",
                        type="shared",
                        attributes={"t": "shared", "ref": "D2:D4", "si": "0"},
                        anchor="D2",
                        row_offset=0,
                        column_offset=0,
                    ),
                    _formula(
                        "D3",
                        None,
                        type="shared",
                        attributes={"t": "shared", "si": "0"},
                        anchor="D2",
                        row_offset=1,
                        column_offset=0,
                    ),
                    _formula(
                        "D4",
                        None,
                        type="shared",
                        attributes={"t": "shared", "si": "0"},
                        anchor="D2",
                        row_offset=2,
                        column_offset=0,
                    ),
                    _formula("E2", 'IFERROR(SQRT(D2),"")', type="normal"),
                ],
                "validations": [],
                "conditional_formats": [],
                "cached_errors": [],
                "merged_ranges": [],
                "hidden_rows": [],
                "hidden_column_intervals": [],
            },
            {
                "name": "Patrones",
                "state": "visible",
                "formulas": [
                    _formula("C2", "tblPatron[[#This Row],[Masa]]*2"),
                ],
                "validations": [],
                "conditional_formats": [],
                "cached_errors": [],
                "merged_ranges": [],
                "hidden_rows": [],
                "hidden_column_intervals": [],
            },
        ],
        "summary": {
            "formula_types": {"normal": 3, "shared": 2, "array": 0},
            "total": 5,
            "shared_without_anchor": [],
            "validation_count": 0,
            "conditional_format_groups": 0,
        },
    }
    # El tipo por omision de las celdas con texto es `normal`.
    for sheet in data["sheets"]:
        assert isinstance(sheet, dict)
        for f in sheet["formulas"]:
            f.setdefault("type", "normal")

    path = tmp_path / "inventario_ooxml.json"
    path.write_text(json.dumps(data, ensure_ascii=False), encoding="utf-8")
    return path
