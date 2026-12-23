"""Generacion de los entregables de la ingenieria inversa.

Escribe en `outputs/<metodo>/` los artefactos que alimentaran la definicion
versionada del metodo. Todos llevan el mismo encabezado de procedencia: de que
archivo salieron, con que hash y con que version de estas herramientas.

Los artefactos **no** son un metodo aprobado. Cada elemento declara si fue
extraido del original, inferido por estas herramientas o esta pendiente de
aclaracion metrologica.
"""

from __future__ import annotations

import csv
import hashlib
import json
from collections import Counter, defaultdict
from dataclasses import dataclass
from pathlib import Path
from typing import Any

import networkx as nx

from metrocal_re import __version__
from metrocal_re.analysis.catalog import build_catalog
from metrocal_re.analysis.certificates import PROFILES, analyze_profiles, comparison_matrix
from metrocal_re.analysis.classification import (
    SHEET_ROLES,
    Category,
    classify_cell,
)
from metrocal_re.analysis.dependencies import DependencyGraph, build_graph, node_id
from metrocal_re.analysis.expansion import ExpansionReport, expand_workbook
from metrocal_re.analysis.patterns import coverage, group_algorithms
from metrocal_re.analysis.tables import infer_table_sheets
from metrocal_re.evidence import build_manifest
from metrocal_re.formula.ast import AST_VERSION
from metrocal_re.formula.parser import parse
from metrocal_re.ooxml.workbook import WorkbookInventory, load_inventory
from metrocal_re.reporting.diagrams import sheet_diagram, subprocess_diagram

#: Version del conjunto de artefactos. Cambiarla obliga a regenerarlos todos.
ARTIFACTS_VERSION = "1"

#: Estado de cada elemento, exigido por el encargo.
STATUS_EXTRACTED = "extraido"
STATUS_INFERRED = "inferido"
STATUS_PENDING = "pendiente_de_aclaracion"


def _provenance(inventory: WorkbookInventory, source_dir: Path) -> dict[str, Any]:
    """Encabezado comun de procedencia."""
    return {
        "artifacts_version": ARTIFACTS_VERSION,
        "ast_version": AST_VERSION,
        "tool_version": __version__,
        "method_code": "NI-MCIT-B-01",
        "source_workbook": inventory.source,
        "source_sha256": inventory.sha256,
        "source_directory": source_dir.name,
        "classification": inventory.classification,
        "extraction_notes": list(inventory.notes),
        "warning": (
            "Artefacto de ingenieria inversa. No es un metodo validado ni "
            "autoriza la emision de certificados."
        ),
    }


def _write(path: Path, payload: Any) -> int:
    """Escribe un artefacto JSON y devuelve su tamano en bytes."""
    path.parent.mkdir(parents=True, exist_ok=True)
    text = json.dumps(payload, ensure_ascii=False, indent=2, sort_keys=False)
    path.write_text(text + "\n", encoding="utf-8")
    return len(text)


@dataclass
class GenerationResult:
    """Resumen de la generacion, para el informe final."""

    files: dict[str, int]
    metrics: dict[str, Any]


def generate(source_dir: Path, output_dir: Path) -> GenerationResult:
    """Ejecuta el analisis completo y escribe todos los entregables."""
    inventory_path = source_dir / "inventario_ooxml.json"
    inventory = load_inventory(inventory_path)
    provenance = _provenance(inventory, source_dir)

    # Si el XLSX original esta disponible, su declaracion de tablas sustituye
    # a cualquier inferencia: es la fuente autoritativa.
    workbook_path = source_dir / inventory.source
    authoritative_tables: dict[str, str] | None = None
    workbook_extraction = None
    if workbook_path.is_file():
        from metrocal_re.ooxml.xlsx import extract as extract_workbook

        workbook_extraction = extract_workbook(workbook_path, inventory.sha256)
        authoritative_tables = {t.name: t.sheet for t in workbook_extraction.tables}
    files: dict[str, int] = {}

    # ---- 1. Manifiesto de fuentes -------------------------------------
    manifest = build_manifest(source_dir, suffixes=(".json", ".md", ".xlsx", ".xlsm"))
    files["source-manifest.json"] = _write(
        output_dir / "source-manifest.json",
        {
            **provenance,
            "documents": [d.to_dict() for d in manifest],
            "declared_workbook_sha256": inventory.sha256,
            "workbook_present": any(
                d.relative_path.lower().endswith((".xlsx", ".xlsm")) for d in manifest
            ),
        },
    )

    # ---- 2. Inventario del libro ---------------------------------------
    sheets_payload = []
    for sheet_info in inventory.sheets:
        kinds = Counter(f.kind for f in sheet_info.formulas)
        sheets_payload.append(
            {
                "name": sheet_info.name,
                "state": sheet_info.state,
                "documented_role": SHEET_ROLES.get(sheet_info.name),
                "formulas_total": len(sheet_info.formulas),
                "formulas_by_type": dict(kinds),
                "validations": len(sheet_info.validations),
                "conditional_formats": len(sheet_info.conditional_formats),
                "cached_errors": [dict(e) for e in sheet_info.cached_errors],
                "merged_ranges": len(sheet_info.merged_ranges),
                "hidden_rows": len(sheet_info.hidden_rows),
                "hidden_column_intervals": len(sheet_info.hidden_column_intervals),
            }
        )
    layouts = infer_table_sheets(inventory, authoritative_tables)
    files["workbook-inventory.json"] = _write(
        output_dir / "workbook-inventory.json",
        {
            **provenance,
            "sheets": sheets_payload,
            "defined_names": [
                {"name": n.name, "definition": n.definition, "scope": n.scope}
                for n in inventory.defined_names
            ],
            "tables": [
                {
                    "name": t.display_name or t.name,
                    "ref": t.ref,
                    "columns": list(t.columns),
                    "sheet": layouts[t.display_name or t.name].sheet
                    if (t.display_name or t.name) in layouts
                    else None,
                    "sheet_status": STATUS_INFERRED
                    if (t.display_name or t.name) in layouts
                    else STATUS_PENDING,
                    "sheet_evidence": layouts[t.display_name or t.name].sheet_evidence
                    if (t.display_name or t.name) in layouts
                    else "la hoja de la tabla no consta en el inventario OOXML",
                }
                for t in inventory.tables
            ],
            "summary_declared_by_extraction": inventory.summary,
        },
    )

    # ---- 3. Expansion de formulas compartidas ---------------------------
    expansion: ExpansionReport = expand_workbook(inventory)
    files["expanded-formulas.json"] = _write(
        output_dir / "expanded-formulas.json",
        {
            **provenance,
            "counts": expansion.counts,
            "declared_total": inventory.summary.get("total"),
            "matches_declared_total": inventory.summary.get("total") == len(expansion.formulas),
            "anomalies": {
                "orphans": expansion.orphans,
                "ambiguous_groups": expansion.ambiguous_groups,
                "out_of_range": expansion.out_of_range,
            },
            "formulas": [f.to_dict() for f in expansion.formulas],
        },
    )

    triples = [(f.sheet, f.cell, f.expanded) for f in expansion.formulas]

    # ---- 4. AST ---------------------------------------------------------
    # Se indexan por texto distinto: miles de celdas comparten formula tras la
    # expansion, y repetir el arbol multiplicaria el tamano sin aportar nada.
    unique: dict[str, dict[str, Any]] = {}
    index: list[dict[str, str]] = []
    unresolved_formulas: list[dict[str, Any]] = []
    for sheet, cell, text in triples:
        digest = hashlib.sha256(text.encode("utf-8")).hexdigest()[:16]
        if digest not in unique:
            parsed = parse(text)
            unique[digest] = parsed.to_dict()
            if not parsed.resolved:
                unresolved_formulas.append(
                    {"sheet": sheet, "cell": cell, "formula": text, "reason": parsed.error}
                )
        index.append({"sheet": sheet, "cell": cell, "ast": digest})
    files["formula-ast.json"] = _write(
        output_dir / "formula-ast.json",
        {
            **provenance,
            "distinct_formulas": len(unique),
            "cells_indexed": len(index),
            "unresolved": len(unresolved_formulas),
            "asts": unique,
            "cell_index": index,
        },
    )

    # ---- 5. Catalogo de funciones ---------------------------------------
    entries = []
    for sheet, cell, text in triples:
        parsed = parse(text)
        if parsed.resolved:
            entries.append((sheet, cell, parsed.functions, text))
    catalog = build_catalog(entries)
    files["function-catalog.json"] = _write(
        output_dir / "function-catalog.json",
        {
            **provenance,
            "functions_total": len(catalog),
            "functions": [u.to_dict() for u in catalog.values()],
        },
    )

    # ---- 6. Grafo de dependencias ---------------------------------------
    expanded_map = {(f.sheet, f.cell): f.expanded for f in expansion.formulas}
    graph: DependencyGraph = build_graph(inventory, expanded_map, authoritative_tables)
    g = graph.graph
    cycles = graph.cycles()
    order = graph.topological_order()

    # El grafo expandido tiene millones de aristas: en el artefacto se publica
    # a nivel de referencia, que es navegable, y las metricas calculadas sobre
    # el grafo completo.
    reference_edges: list[dict[str, Any]] = []
    for sheet, cell, text in triples:
        parsed = parse(text)
        if not parsed.resolved:
            continue
        reference_edges.append(
            {
                "node": node_id(sheet, cell),
                "references": sorted({r.raw for r in parsed.references}),
                "names": sorted(parsed.names),
                "tables": sorted(parsed.structured),
            }
        )

    sheet_graph = nx.DiGraph()
    for source, target in g.edges():
        a, b = source.split("!", 1)[0], target.split("!", 1)[0]
        if a != b:
            sheet_graph.add_edge(a, b)

    files["dependency-graph.json"] = _write(
        output_dir / "dependency-graph.json",
        {
            **provenance,
            "granularity": "celda (metricas) y referencia (aristas publicadas)",
            "metrics": {
                "nodes": g.number_of_nodes(),
                "edges_expanded": g.number_of_edges(),
                "formula_nodes": len(graph.formula_nodes),
                "input_nodes": len(graph.input_nodes),
                "terminal_nodes": len(graph.terminal_nodes),
                "cyclic_components": len(cycles),
                "topological_order_available": order is not None,
                "unresolved_references": len(graph.unresolved),
                "truncated_ranges": len(graph.truncated_ranges),
            },
            "cycles": [{"size": len(c), "cells": c[:50]} for c in cycles],
            "sheet_level_edges": sorted(
                [{"from": a, "to": b} for a, b in sheet_graph.edges()],
                key=lambda e: (e["from"], e["to"]),
            ),
            "unresolved_references": graph.unresolved[:500],
            "truncated_ranges": graph.truncated_ranges[:200],
            "reference_level_edges": reference_edges,
        },
    )

    # ---- 7. Clasificacion y catalogo de variables ------------------------
    classifications = []
    for node in g.nodes():
        sheet, cell = node.split("!", 1)
        cell_formula = expanded_map.get((sheet, cell))
        classifications.append(
            classify_cell(
                sheet,
                cell,
                has_formula=cell_formula is not None,
                formula=cell_formula,
                dependencies=g.in_degree(node),
                dependents=g.out_degree(node),
            )
        )
    by_category = Counter(c.category.value for c in classifications)
    by_confidence = Counter(c.confidence.value for c in classifications)

    files["semantic-mapping.json"] = _write(
        output_dir / "semantic-mapping.json",
        {
            **provenance,
            "method": (
                "clasificacion por evidencia estructural y por las zonas "
                "documentadas por Metrocal. Nunca por color de celda."
            ),
            "totals_by_category": dict(by_category.most_common()),
            "totals_by_confidence": dict(by_confidence.most_common()),
            "cells": [c.to_dict() for c in classifications],
        },
    )

    results = [c for c in classifications if c.category is Category.RESULT]
    inputs = [c for c in classifications if not c.has_formula and c.dependents > 0]
    files["variable-catalog.json"] = _write(
        output_dir / "variable-catalog.json",
        {
            **provenance,
            "note": (
                "Catalogo de celdas con papel de variable. Los identificadores "
                "semanticos definitivos requieren validacion metrologica."
            ),
            "defined_names": [
                {
                    "name": n.name,
                    "definition": n.definition,
                    "status": STATUS_EXTRACTED,
                }
                for n in inventory.defined_names
            ],
            "results_total": len(results),
            "inputs_total": len(inputs),
            "results": [c.to_dict() for c in results],
        },
    )

    files["input-schema.json"] = _write(
        output_dir / "input-schema.json",
        {
            **provenance,
            "status": STATUS_PENDING,
            "limitation": (
                "El inventario no contiene los valores de las celdas sin "
                "formula, de modo que no es posible distinguir una captura "
                "manual de una constante o de un valor de catalogo. Este "
                "esquema enumera las celdas candidatas, no un formulario."
            ),
            "candidate_inputs_total": len(inputs),
            "candidates_by_sheet": dict(Counter(c.sheet for c in inputs).most_common()),
            "candidates": [c.to_dict() for c in inputs],
        },
    )

    # ---- 8. Tablas de referencia ----------------------------------------
    files["reference-tables.json"] = _write(
        output_dir / "reference-tables.json",
        {
            **provenance,
            "limitation": (
                "Se describen la geometria y las columnas de cada tabla. Los "
                "**valores** no estan en el inventario: requieren el XLSX "
                "original autorizado."
            ),
            "tables": [
                {
                    "name": name,
                    "sheet": layout.sheet,
                    "sheet_evidence": layout.sheet_evidence,
                    "header_row": layout.header_row,
                    "first_data_row": layout.first_data_row,
                    "last_data_row": layout.last_data_row,
                    "columns": list(layout.columns),
                    "values_available": False,
                }
                for name, layout in sorted(layouts.items())
            ],
            "tables_without_sheet": sorted(
                {(t.display_name or t.name) for t in inventory.tables} - set(layouts)
            ),
        },
    )

    # ---- 9. Algoritmos ---------------------------------------------------
    groups = group_algorithms(triples)
    files["algorithms.json"] = _write(
        output_dir / "algorithms.json",
        {
            **provenance,
            "coverage": coverage(groups),
            "algorithms": [g.to_dict() for g in groups],
        },
    )

    # ---- 10. Perfiles de certificado -------------------------------------
    profiles = analyze_profiles(triples)
    files["certificate-profiles.json"] = _write(
        output_dir / "certificate-profiles.json",
        {
            **provenance,
            "warning": (
                "FIXED devuelve texto, no un numero. Un valor formateado no es "
                "un resultado de calculo."
            ),
            "pending_metrological_decision": (
                "El significado de +ONA / -ONA y sus condiciones de uso deben "
                "confirmarse con el responsable metrologico."
            ),
            "profiles": [profiles[p].to_dict() for p in PROFILES],
            "comparison_matrix": comparison_matrix(profiles),
        },
    )

    # ---- 11. Matriz de trazabilidad --------------------------------------
    traceability = output_dir / "traceability-matrix.csv"
    traceability.parent.mkdir(parents=True, exist_ok=True)
    with traceability.open("w", encoding="utf-8", newline="") as handle:
        writer = csv.writer(handle)
        writer.writerow(
            [
                "perfil",
                "celda_certificado",
                "formula",
                "produce_texto",
                "decimales",
                "origenes_directos",
                "dependencias_transitivas",
                "entradas_alcanzadas",
            ]
        )
        reverse = g.reverse(copy=False)
        rows_written = 0
        input_nodes = {c.sheet + "!" + c.cell for c in inputs}
        for profile in PROFILES:
            for item in profiles[profile].fields:
                node = node_id(profile, item.cell)
                ancestors = nx.descendants(reverse, node) if node in reverse else set()
                writer.writerow(
                    [
                        profile,
                        item.cell,
                        item.formula,
                        "si" if item.produces_text else "no",
                        item.decimals or "",
                        " | ".join(item.sources[:8]),
                        len(ancestors),
                        len(ancestors & input_nodes),
                    ]
                )
                rows_written += 1
    files["traceability-matrix.csv"] = traceability.stat().st_size

    # ---- 12. Inconsistencias, pendientes y casos de regresion ------------
    cached_errors = [
        {"sheet": item.name, **dict(e)} for item in inventory.sheets for e in item.cached_errors
    ]
    constants_used = defaultdict(list)
    for sheet, cell, text in triples:
        for constant in ("453.592", "0.453592", "2.20462", "0.0022"):
            if constant in text:
                constants_used[constant].append(f"{sheet}!{cell}")

    files["inconsistencies.json"] = _write(
        output_dir / "inconsistencies.json",
        {
            **provenance,
            "note": "Hallazgos registrados, no corregidos. La decision es metrologica.",
            "cached_errors": cached_errors,
            "conversion_constants": {
                k: {"occurrences": len(v), "examples": v[:10]}
                for k, v in sorted(constants_used.items())
            },
            "expansion_anomalies": {
                "orphans": expansion.orphans,
                "ambiguous_groups": expansion.ambiguous_groups,
                "out_of_range": expansion.out_of_range,
            },
            "cyclic_components": [{"size": len(c), "cells": c[:20]} for c in cycles],
        },
    )

    files["unresolved-items.json"] = _write(
        output_dir / "unresolved-items.json",
        {
            **provenance,
            "unparsed_formulas": unresolved_formulas,
            "unresolved_references": graph.unresolved,
            "tables_without_sheet": sorted(
                {(t.display_name or t.name) for t in inventory.tables} - set(layouts)
            ),
            "undetermined_cells": sum(
                1 for c in classifications if c.category is Category.UNDETERMINED
            ),
            "blocking_for_phase_completion": [
                "No se dispone del XLSX original: faltan valores de celdas sin "
                "formula, tablas de referencia, formatos numericos, filas y "
                "columnas ocultas, comentarios, proteccion y configuracion de "
                "impresion.",
                "Sin valores no es posible construir casos dorados ni "
                "comprobar equivalencia numerica.",
            ],
        },
    )

    files["regression-cases.json"] = _write(
        output_dir / "regression-cases.json",
        {
            **provenance,
            "status": STATUS_PENDING,
            "cases": [],
            "infrastructure_ready": True,
            "limitation": (
                "No se han construido casos: el inventario no contiene valores "
                "de entrada ni resultados, y no hay acceso a un entorno de "
                "referencia de Excel autorizado."
            ),
            "required_to_build_cases": [
                "XLSX original autorizado",
                "Calibraciones historicas aprobadas y anonimizadas, con certificado",
                "Tolerancias de aceptacion por resultado, aprobadas por el responsable metrologico",
            ],
            "comparison_dimensions": [
                "variables de entrada",
                "resultados intermedios",
                "resultados finales",
                "incertidumbre",
                "unidades",
                "redondeos",
                "texto publicado en el certificado",
            ],
        },
    )

    # ---- 13. Borrador de metodo ------------------------------------------
    files["method-draft.json"] = _write(
        output_dir / "method-draft.json",
        {
            **provenance,
            "$schema": "../../schemas/method-draft.schema.json",
            "method_code": "NI-MCIT-B-01",
            "version_id": "borrador-ingenieria-inversa-1",
            "status": "borrador",
            "approved": False,
            "statement": (
                "Borrador derivado de la ingenieria inversa. NO es un metodo "
                "aprobado ni autoriza la emision de certificados."
            ),
            "element_status_legend": {
                STATUS_EXTRACTED: "tomado literalmente del inventario OOXML",
                STATUS_INFERRED: "deducido por estas herramientas, con evidencia",
                STATUS_PENDING: "requiere decision del responsable metrologico",
            },
            "sheets": [
                {
                    "name": item.name,
                    "role": SHEET_ROLES.get(item.name),
                    "status": STATUS_EXTRACTED,
                }
                for item in inventory.sheets
            ],
            "defined_names": [
                {"name": n.name, "definition": n.definition, "status": STATUS_EXTRACTED}
                for n in inventory.defined_names
            ],
            "algorithms_summary": coverage(groups),
            "certificate_profiles": [
                {
                    "profile": p,
                    "fields": len(profiles[p].fields),
                    "uses_second_table": profiles[p].uses_second_table,
                    "meaning_status": STATUS_PENDING,
                }
                for p in PROFILES
            ],
            "inputs": {
                "candidates": len(inputs),
                "status": STATUS_PENDING,
                "reason": "faltan los valores de las celdas sin formula",
            },
            "reference_tables": {
                "declared": len(inventory.tables),
                "with_sheet_resolved": len(layouts),
                "values_available": False,
                "status": STATUS_PENDING,
            },
            "numeric_policy": {
                "status": STATUS_PENDING,
                "reason": (
                    "no se han determinado los formatos numericos ni el "
                    "comportamiento de redondeo sin el XLSX original"
                ),
            },
        },
    )

    # ---- 14. Diagramas por subproceso ------------------------------------
    reports = output_dir / "reports"
    reports.mkdir(parents=True, exist_ok=True)

    diagram_files = {"dependencias-entre-hojas.mmd": sheet_diagram(g)}
    subprocesses: list[tuple[str, str, list[str]]] = [
        ("repetibilidad.mmd", "Repetibilidad", ["Calibración!G45"]),
        ("excentricidad.mmd", "Excentricidad", ["Calibración!C54", "Calibración!C52"]),
        ("densidad-del-aire.mmd", "Densidad del aire", ["kU(E)!X8"]),
        (
            "incertidumbre-combinada.mmd",
            "Incertidumbre combinada y factor de cobertura",
            ["kU(E)!H20", "kU(E)!H51", "kU(E)!G39"],
        ),
        ("cmc.mmd", "Capacidad de medicion y calibracion", ["CMC!M16"]),
    ]
    for filename, title, targets in subprocesses:
        diagram_files[filename] = subprocess_diagram(g, title, targets, depth=2)
    for profile in PROFILES:
        cells = [node_id(profile, f.cell) for f in profiles[profile].fields[:6]]
        diagram_files[f"certificado-{profile.replace('&', '-')}.mmd"] = subprocess_diagram(
            g, f"Certificado {profile}", cells, depth=1
        )

    for filename, content in diagram_files.items():
        path = reports / filename
        path.write_text(content + "\n", encoding="utf-8")
        files[f"reports/{filename}"] = path.stat().st_size

    metrics = {
        "sheets": len(inventory.sheets),
        "formulas_inventoried": len(expansion.formulas),
        "formulas_declared": inventory.summary.get("total"),
        "shared_expanded": expansion.counts.get("shared", 0),
        "distinct_formulas": len(unique),
        "formulas_parsed": len(expansion.formulas) - len(unresolved_formulas),
        "formulas_unparsed": len(unresolved_formulas),
        "excel_functions": len(catalog),
        "graph_nodes": g.number_of_nodes(),
        "graph_edges": g.number_of_edges(),
        "cyclic_components": len(cycles),
        "unresolved_references": len(graph.unresolved),
        "algorithms": len(groups),
        "algorithms_for_80_percent": coverage(groups)["algoritmos_para_cubrir_80_por_ciento"],
        "defined_names": len(inventory.defined_names),
        "tables": len(inventory.tables),
        "tables_with_sheet": len(layouts),
        "candidate_inputs": len(inputs),
        "certificate_fields": sum(len(profiles[p].fields) for p in PROFILES),
        "diagrams": len(diagram_files),
    }
    return GenerationResult(files=files, metrics=metrics)
