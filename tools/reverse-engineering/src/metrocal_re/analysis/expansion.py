"""Expansion de las formulas compartidas del libro.

Reconstruye el texto aplicable a cada celda del grupo compartido a partir del
ancla y del desplazamiento, y deja constancia de las anomalias en lugar de
ocultarlas.
"""

from __future__ import annotations

from dataclasses import dataclass, field

from metrocal_re.formula.translate import ExpandedFormula, translate
from metrocal_re.ooxml.workbook import WorkbookInventory


@dataclass
class ExpansionReport:
    """Resultado de expandir todas las formulas del libro."""

    formulas: list[ExpandedFormula] = field(default_factory=list)
    #: Celdas compartidas cuyo grupo no tiene ancla con texto.
    orphans: list[dict[str, object]] = field(default_factory=list)
    #: Grupos compartidos con mas de un ancla con texto.
    ambiguous_groups: list[dict[str, object]] = field(default_factory=list)
    #: Expansiones que produjeron `#REF!`.
    out_of_range: list[dict[str, object]] = field(default_factory=list)

    @property
    def counts(self) -> dict[str, int]:
        """Resumen numerico."""
        by_kind: dict[str, int] = {}
        for f in self.formulas:
            by_kind[f.kind] = by_kind.get(f.kind, 0) + 1
        return {
            "total": len(self.formulas),
            **by_kind,
            "orphans": len(self.orphans),
            "ambiguous_groups": len(self.ambiguous_groups),
            "out_of_range": len(self.out_of_range),
        }


def expand_workbook(inventory: WorkbookInventory) -> ExpansionReport:
    """Reconstruye el texto de formula de todas las celdas del libro."""
    report = ExpansionReport()

    # Indice de anclas por (hoja, indice compartido).
    anchors: dict[tuple[str, str], list[str]] = {}
    for cell in inventory.formulas:
        if cell.kind == "shared" and cell.has_text and cell.shared_index is not None:
            anchors.setdefault((cell.sheet, cell.shared_index), []).append(cell.literal or "")

    for key, texts in anchors.items():
        if len(texts) > 1:
            report.ambiguous_groups.append(
                {"sheet": key[0], "shared_index": key[1], "anchors": len(texts)}
            )

    for cell in inventory.formulas:
        if cell.has_text:
            report.formulas.append(
                ExpandedFormula(
                    sheet=cell.sheet,
                    cell=cell.cell,
                    kind=cell.kind,
                    literal=cell.literal,
                    expanded=(cell.literal or "").strip(),
                    anchor=cell.anchor,
                    row_offset=cell.row_offset,
                    column_offset=cell.column_offset,
                    shared_index=cell.shared_index,
                )
            )
            continue

        if cell.kind != "shared" or cell.shared_index is None:
            report.orphans.append(
                {
                    "sheet": cell.sheet,
                    "cell": cell.cell,
                    "type": cell.kind,
                    "reason": "celda sin texto de formula y sin grupo compartido",
                }
            )
            continue

        anchor_texts = anchors.get((cell.sheet, cell.shared_index))
        if not anchor_texts:
            report.orphans.append(
                {
                    "sheet": cell.sheet,
                    "cell": cell.cell,
                    "shared_index": cell.shared_index,
                    "reason": "el grupo compartido no tiene ancla con texto",
                }
            )
            continue

        expanded = translate(anchor_texts[0], cell.row_offset, cell.column_offset)
        if "#REF!" in expanded and "#REF!" not in anchor_texts[0]:
            report.out_of_range.append(
                {"sheet": cell.sheet, "cell": cell.cell, "expanded": expanded}
            )

        report.formulas.append(
            ExpandedFormula(
                sheet=cell.sheet,
                cell=cell.cell,
                kind=cell.kind,
                literal=None,
                expanded=expanded,
                anchor=cell.anchor,
                row_offset=cell.row_offset,
                column_offset=cell.column_offset,
                shared_index=cell.shared_index,
                note="reconstruida desde el ancla del grupo compartido",
            )
        )

    return report
