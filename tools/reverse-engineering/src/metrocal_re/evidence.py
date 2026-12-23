"""Preservacion de la evidencia documental.

Antes de analizar un documento se registra su huella criptografica. Asi puede
demostrarse, en cualquier revision posterior, que el analisis se hizo sobre el
archivo que se dice y que el original no fue alterado.
"""

from __future__ import annotations

import hashlib
import json
from collections.abc import Iterable, Iterator
from dataclasses import asdict, dataclass
from pathlib import Path

#: Tamano de bloque de lectura. Evita cargar archivos grandes en memoria.
CHUNK_SIZE = 1024 * 1024


@dataclass(frozen=True, slots=True)
class DocumentFingerprint:
    """Huella de un documento original."""

    relative_path: str
    size_bytes: int
    sha256: str

    def to_dict(self) -> dict[str, object]:
        """Representacion serializable."""
        return asdict(self)


def sha256_of(path: Path) -> str:
    """Calcula el SHA-256 de un archivo leyendo por bloques."""
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        while chunk := handle.read(CHUNK_SIZE):
            digest.update(chunk)
    return digest.hexdigest()


def iter_documents(
    root: Path, suffixes: Iterable[str] = (".xlsx", ".xlsm", ".xls")
) -> Iterator[Path]:
    """Recorre los documentos candidatos bajo `root`, en orden estable."""
    allowed = {s.lower() for s in suffixes}
    for path in sorted(root.rglob("*")):
        if path.is_file() and path.suffix.lower() in allowed:
            yield path


def build_manifest(
    root: Path, suffixes: Iterable[str] = (".xlsx", ".xlsm", ".xls")
) -> list[DocumentFingerprint]:
    """Construye el manifiesto de huellas de los documentos de `root`.

    Args:
        root: directorio con los documentos originales.
        suffixes: extensiones a inventariar.

    Raises:
        FileNotFoundError: si el directorio no existe.
    """
    if not root.is_dir():
        raise FileNotFoundError(f"no existe el directorio de evidencia: {root}")

    return [
        DocumentFingerprint(
            relative_path=path.relative_to(root).as_posix(),
            size_bytes=path.stat().st_size,
            sha256=sha256_of(path),
        )
        for path in iter_documents(root, suffixes)
    ]


def write_manifest(manifest: list[DocumentFingerprint], output: Path) -> None:
    """Escribe el manifiesto en JSON, ordenado y reproducible."""
    output.parent.mkdir(parents=True, exist_ok=True)
    payload = {
        "schema": "metrocal/evidence-manifest/1",
        "documents": [item.to_dict() for item in manifest],
    }
    output.write_text(json.dumps(payload, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")


def verify_manifest(root: Path, manifest: list[DocumentFingerprint]) -> list[str]:
    """Comprueba que los documentos siguen coincidiendo con su huella.

    Returns:
        Lista de discrepancias detectadas. Vacia si todo coincide.
    """
    problems: list[str] = []
    for entry in manifest:
        path = root / entry.relative_path
        if not path.is_file():
            problems.append(f"falta el documento {entry.relative_path}")
            continue
        actual = sha256_of(path)
        if actual != entry.sha256:
            problems.append(
                f"{entry.relative_path}: el hash cambio "
                f"(registrado {entry.sha256[:12]}..., actual {actual[:12]}...)"
            )
    return problems
