"""La evidencia original debe preservarse y poder verificarse."""

from __future__ import annotations

from pathlib import Path

import pytest

from metrocal_re.evidence import build_manifest, sha256_of, verify_manifest, write_manifest


def create_fake_workbook(path: Path, contenido: bytes = b"contenido") -> Path:
    path.write_bytes(contenido)
    return path


def test_sha256_is_stable(tmp_path: Path) -> None:
    archivo = create_fake_workbook(tmp_path / "a.xlsx")
    assert sha256_of(archivo) == sha256_of(archivo)


def test_manifest_records_every_document(tmp_path: Path) -> None:
    create_fake_workbook(tmp_path / "uno.xlsx")
    create_fake_workbook(tmp_path / "dos.xlsm", b"otro")
    create_fake_workbook(tmp_path / "ignorar.txt", b"no es un libro")

    manifiesto = build_manifest(tmp_path)

    assert [d.relative_path for d in manifiesto] == ["dos.xlsm", "uno.xlsx"]
    assert all(len(d.sha256) == 64 for d in manifiesto)


def test_verification_detects_a_modification(tmp_path: Path) -> None:
    archivo = create_fake_workbook(tmp_path / "uno.xlsx")
    manifiesto = build_manifest(tmp_path)
    assert verify_manifest(tmp_path, manifiesto) == []

    archivo.write_bytes(b"contenido alterado")
    problemas = verify_manifest(tmp_path, manifiesto)

    assert len(problemas) == 1
    assert "el hash cambio" in problemas[0]


def test_verification_detects_a_missing_document(tmp_path: Path) -> None:
    archivo = create_fake_workbook(tmp_path / "uno.xlsx")
    manifiesto = build_manifest(tmp_path)
    archivo.unlink()

    assert verify_manifest(tmp_path, manifiesto) == ["falta el documento uno.xlsx"]


def test_manifest_is_written_as_json(tmp_path: Path) -> None:
    create_fake_workbook(tmp_path / "uno.xlsx")
    salida = tmp_path / "salida" / "manifiesto.json"

    write_manifest(build_manifest(tmp_path), salida)

    assert salida.is_file()
    assert '"schema": "metrocal/evidence-manifest/1"' in salida.read_text(encoding="utf-8")


def test_fails_when_the_directory_does_not_exist(tmp_path: Path) -> None:
    with pytest.raises(FileNotFoundError):
        build_manifest(tmp_path / "inexistente")
