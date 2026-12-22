"""La CLI debe devolver codigos de salida utilizables en CI."""

from __future__ import annotations

from pathlib import Path

from metrocal_re.cli import main


def test_hash_and_verify_complete_the_full_cycle(tmp_path: Path) -> None:
    origen = tmp_path / "raw"
    origen.mkdir()
    (origen / "workbook.xlsx").write_bytes(b"contenido")
    manifiesto = tmp_path / "manifiesto.json"

    assert main(["hash", str(origen), "--output", str(manifiesto)]) == 0
    assert main(["verify", str(origen), "--manifest", str(manifiesto)]) == 0

    (origen / "workbook.xlsx").write_bytes(b"alterado")
    assert main(["verify", str(origen), "--manifest", str(manifiesto)]) == 1


def test_a_missing_directory_returns_exit_code_2(tmp_path: Path) -> None:
    assert main(["hash", str(tmp_path / "nada"), "--output", str(tmp_path / "m.json")]) == 2
