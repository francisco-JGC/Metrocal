"""Clasificacion semantica de las celdas del metodo.

Cada celda se clasifica **con la evidencia que la respalda** y un nivel de
confianza explicito. Las reglas son deliberadamente conservadoras:

- Una celda con formula es derivada; si ademas esta en una hoja de
  presentacion, es un campo de certificado.
- Una celda sin formula a la que apunta alguna formula es un dato de entrada
  **candidato**: sin el XLSX original no se puede distinguir una captura
  manual de una constante o de un valor de catalogo, porque el inventario no
  trae los valores de las celdas sin formula.
- **Nunca** se clasifica por color de celda. El inventario no los trae, y el
  propio Metrocal advierte de que el color no prueba nada.

Las zonas documentadas por Metrocal en la especificacion de trabajo se usan
como evidencia adicional, marcadas como tal.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from enum import StrEnum

from metrocal_re.formula.translate import CellReferenceError, parse_cell


class Category(StrEnum):
    """Categorias semanticas previstas por el encargo."""

    MANUAL_INPUT = "entrada_manual"
    ADMINISTRATIVE = "dato_administrativo"
    INSTRUMENT = "dato_del_instrumento"
    ENVIRONMENT = "condicion_ambiental"
    STANDARD = "dato_de_patron"
    CATALOG = "catalogo"
    CONSTANT = "constante"
    CONFIGURATION = "configuracion"
    MEASUREMENT = "medicion"
    INTERMEDIATE = "variable_intermedia"
    RESULT = "resultado"
    VALIDATION = "validacion"
    PRESENTATION = "presentacion"
    EVIDENCE = "evidencia"
    OUT_OF_SCOPE = "fuera_de_alcance"
    #: No se puede decidir con la evidencia disponible.
    UNDETERMINED = "sin_determinar"


class Confidence(StrEnum):
    """Fuerza de la evidencia que respalda la clasificacion."""

    #: Se deduce de la estructura del propio libro.
    STRUCTURAL = "estructural"
    #: Respaldada por la especificacion de trabajo de Metrocal.
    DOCUMENTED = "documentada"
    #: Inferida; requiere confirmacion del responsable metrologico.
    INFERRED = "inferida"


#: Papel de cada hoja, segun la tabla de la especificacion de Metrocal.
SHEET_ROLES: dict[str, str] = {
    "General": "identificacion, instrumento, ambiente, cliente",
    "Calibración": "puntos, composicion de masas, mediciones, trazabilidad",
    "+ONA_kg": "presentacion",
    "+ONA_lb&kg": "presentacion",
    "+ONA_kg&lb": "presentacion",
    "-ONA_lb&kg": "presentacion",
    "-ONA_kg": "presentacion",
    "BD Patron": "patrones y tablas",
    "kU(E)": "incertidumbre, factores, conversiones",
    "CMC": "capacidad de medicion y calibracion",
    "Etiqueta": "etiqueta",
    "BD Clientes": "catalogo privado; no exportar datos personales",
}

#: Hojas cuyo contenido es presentacion del certificado.
CERTIFICATE_SHEETS = frozenset({"+ONA_kg", "+ONA_lb&kg", "+ONA_kg&lb", "-ONA_lb&kg", "-ONA_kg"})

#: Zonas documentadas por Metrocal en la especificacion de trabajo, seccion 2.
#: (hoja, columna inicial, fila inicial, columna final, fila final, categoria,
#:  descripcion)
DOCUMENTED_ZONES: list[tuple[str, str, str, Category, str]] = [
    ("General", "E3", "F18", Category.ADMINISTRATIVE, "datos administrativos e instrumento"),
    (
        "General",
        "H3",
        "I19",
        Category.ENVIRONMENT,
        "lugar, higrotermometro, temperatura, HR y presion",
    ),
    ("General", "K2", "L6", Category.ADMINISTRATIVE, "cliente, direccion y lugar"),
    (
        "Calibración",
        "F3",
        "J18",
        Category.CONFIGURATION,
        "rango y seleccion de puntos de calibracion",
    ),
    ("Calibración", "C15", "C16", Category.CONFIGURATION, "unidad de escala y resolucion dT"),
    ("Calibración", "M4", "CD54", Category.MEASUREMENT, "composicion de masas por punto"),
    ("Calibración", "B22", "G33", Category.MEASUREMENT, "linealidad"),
    ("Calibración", "E40", "F44", Category.MEASUREMENT, "captura de repetibilidad"),
    ("Calibración", "E51", "F55", Category.MEASUREMENT, "captura de excentricidad"),
    ("Calibración", "CG4", "CM506", Category.STANDARD, "trazabilidad de patrones"),
    ("BD Patron", "C6", "L10", Category.CATALOG, "equipos ambientales"),
    ("BD Patron", "B14", "T110", Category.CATALOG, "catalogo de masas patron"),
    ("kU(E)", "S3", "Y12", Category.INTERMEDIATE, "densidad del ambiente"),
    ("kU(E)", "AB5", "AK56", Category.INTERMEDIATE, "empuje del aire"),
    ("kU(E)", "H12", "Q20", Category.INTERMEDIATE, "contribuciones de incertidumbre"),
    ("kU(E)", "H25", "Q33", Category.INTERMEDIATE, "contribuciones de incertidumbre"),
    ("kU(E)", "G38", "H60", Category.INTERMEDIATE, "grados de libertad y factor de cobertura"),
    ("kU(E)", "T21", "Y31", Category.RESULT, "resultados y unidades"),
    ("kU(E)", "T36", "Y46", Category.RESULT, "resultados y unidades, segunda tabla"),
    ("CMC", "I15", "M26", Category.RESULT, "CMC por punto"),
]


@dataclass
class CellClassification:
    """Clasificacion de una celda concreta."""

    sheet: str
    cell: str
    category: Category
    confidence: Confidence
    evidence: list[str] = field(default_factory=list)
    has_formula: bool = False
    formula: str | None = None
    dependencies: int = 0
    dependents: int = 0
    note: str | None = None

    def to_dict(self) -> dict[str, object]:
        """Representacion serializable."""
        return {
            "sheet": self.sheet,
            "cell": self.cell,
            "reference": f"{self.sheet}!{self.cell}",
            "category": self.category.value,
            "confidence": self.confidence.value,
            "evidence": self.evidence,
            "has_formula": self.has_formula,
            "formula": self.formula,
            "dependencies": self.dependencies,
            "dependents": self.dependents,
            "note": self.note,
        }


def _in_zone(cell: str, start: str, end: str) -> bool:
    """Indica si una celda cae dentro de un rango rectangular."""
    try:
        position = parse_cell(cell)
        first = parse_cell(start)
        last = parse_cell(end)
    except CellReferenceError:
        return False
    return min(first.column, last.column) <= position.column <= max(
        first.column, last.column
    ) and min(first.row, last.row) <= position.row <= max(first.row, last.row)


def documented_zone(sheet: str, cell: str) -> tuple[Category, str] | None:
    """Devuelve la zona documentada que contiene la celda, si existe."""
    for zone_sheet, start, end, category, description in DOCUMENTED_ZONES:
        if zone_sheet == sheet and _in_zone(cell, start, end):
            return category, description
    return None


def classify_cell(
    sheet: str,
    cell: str,
    *,
    has_formula: bool,
    formula: str | None,
    dependencies: int,
    dependents: int,
) -> CellClassification:
    """Clasifica una celda con la evidencia disponible."""
    evidence: list[str] = []
    zone = documented_zone(sheet, cell)

    if sheet in CERTIFICATE_SHEETS:
        evidence.append(f"hoja de presentacion `{sheet}` segun la especificacion de Metrocal")
        return CellClassification(
            sheet,
            cell,
            Category.PRESENTATION,
            Confidence.DOCUMENTED,
            evidence,
            has_formula,
            formula,
            dependencies,
            dependents,
        )

    if sheet == "Etiqueta":
        evidence.append("hoja `Etiqueta`: presentacion")
        return CellClassification(
            sheet,
            cell,
            Category.PRESENTATION,
            Confidence.DOCUMENTED,
            evidence,
            has_formula,
            formula,
            dependencies,
            dependents,
        )

    if sheet == "BD Clientes":
        evidence.append("catalogo privado de clientes; fuera del alcance del calculo")
        return CellClassification(
            sheet,
            cell,
            Category.OUT_OF_SCOPE,
            Confidence.DOCUMENTED,
            evidence,
            has_formula,
            formula,
            dependencies,
            dependents,
            note="no exportar datos personales",
        )

    if zone is not None:
        category, description = zone
        evidence.append(f"zona documentada por Metrocal: {description}")
        # Dentro de una zona documentada, una celda con formula sigue siendo
        # derivada: la zona indica el tema, no que el dato sea capturado.
        if has_formula and category in (
            Category.MANUAL_INPUT,
            Category.MEASUREMENT,
            Category.ADMINISTRATIVE,
            Category.ENVIRONMENT,
            Category.CATALOG,
            Category.CONFIGURATION,
            Category.STANDARD,
        ):
            evidence.append("contiene formula: es derivada, no capturada")
            return CellClassification(
                sheet,
                cell,
                Category.INTERMEDIATE,
                Confidence.STRUCTURAL,
                evidence,
                has_formula,
                formula,
                dependencies,
                dependents,
                note=f"ubicada en la zona de {description}",
            )
        return CellClassification(
            sheet,
            cell,
            category,
            Confidence.DOCUMENTED,
            evidence,
            has_formula,
            formula,
            dependencies,
            dependents,
        )

    if has_formula:
        if dependents == 0:
            evidence.append("celda con formula de la que no depende ninguna otra")
            return CellClassification(
                sheet,
                cell,
                Category.RESULT,
                Confidence.INFERRED,
                evidence,
                has_formula,
                formula,
                dependencies,
                dependents,
                note="terminal del grafo; confirmar si se publica o es auxiliar",
            )
        evidence.append("celda con formula de la que dependen otras")
        return CellClassification(
            sheet,
            cell,
            Category.INTERMEDIATE,
            Confidence.STRUCTURAL,
            evidence,
            has_formula,
            formula,
            dependencies,
            dependents,
        )

    evidence.append("celda sin formula referenciada por alguna formula")
    return CellClassification(
        sheet,
        cell,
        Category.UNDETERMINED,
        Confidence.INFERRED,
        evidence,
        has_formula,
        formula,
        dependencies,
        dependents,
        note=(
            "el inventario no trae los valores de las celdas sin formula: "
            "no se puede distinguir captura manual de constante o catalogo "
            "sin el XLSX original"
        ),
    )
