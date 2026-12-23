#!/usr/bin/env python3
"""Verifica la convención de idioma del repositorio.

    el CÓDIGO va en inglés · los COMENTARIOS y los textos de producto, en español

Esta comprobación existe porque la convención escrita no bastó: se incumplió
dos veces. Ahora falla la integración continua.

Qué revisa:

1. Nombres de archivo de código.
2. Identificadores declarados en Go, Rust, TypeScript y Python.
3. Nombres de restricciones, índices y disparadores de SQL.

Qué NO revisa, deliberadamente:

- Comentarios y cadenas de texto: van en español a propósito.
- `docs/`, que es documentación en español.
- El catálogo de funciones del DSL, cuyo vocabulario va en español por
  decisión registrada en `docs/adr/0012`.

El detector compara **palabra por palabra** tras partir el identificador en
sus componentes. Comparar subcadenas producía falsos positivos (`valida`
dentro de `validate`), y un detector con falsos positivos se acaba
desactivando.
"""

from __future__ import annotations

import re
import subprocess
import sys
from pathlib import Path

#: Palabras inequívocamente españolas. Se excluyen las que también son
#: inglés o se le parecen demasiado: version, formula, variable, table, total.
SPANISH_WORDS = frozenset(
    """
    metodo metodos captura capturas laboratorio sistema fallo fallos salida
    salidas plantilla plantillas imagen imagenes perfil perfiles celda celdas
    ejecucion ejecuciones busqueda busquedas unica unico vigente inmutable
    coherente oficial valido valida estado estados calculo calculos resultado
    resultados prueba pruebas archivo archivos entrada entradas valores
    borrador borradores sesion sesiones seccion secciones fila filas columna
    columnas tabla tablas verde rojo caso casos raiz aprobacion nombre nombres
    numero numeros fecha fechas usuario usuarios cliente clientes patron
    patrones medicion mediciones unidad unidades
    """.split()
)

#: Declaraciones de identificadores, por extensión.
DECLARATIONS: dict[str, re.Pattern[str]] = {
    ".go": re.compile(r"^\s*(?:func(?:\s+\([^)]*\))?|type|var|const)\s+([A-Za-z_]\w*)"),
    ".rs": re.compile(r"^\s*(?:pub\s+)?(?:async\s+)?(?:fn|struct|enum|trait|const|static|type)\s+([A-Za-z_]\w*)"),
    ".ts": re.compile(r"^\s*(?:export\s+)?(?:async\s+)?(?:function|const|let|var|type|interface|class|enum)\s+([A-Za-z_$]\w*)"),
    ".tsx": re.compile(r"^\s*(?:export\s+)?(?:async\s+)?(?:function|const|let|var|type|interface|class|enum)\s+([A-Za-z_$]\w*)"),
    ".py": re.compile(r"^\s*(?:def|class)\s+([A-Za-z_]\w*)"),
}

#: Nombres de objetos de SQL cuyo nombre elegimos nosotros.
SQL_NAMES = re.compile(
    r"\b(?:CONSTRAINT|CREATE\s+(?:UNIQUE\s+)?INDEX|CREATE\s+TRIGGER|CREATE\s+TYPE)\s+([A-Za-z_.]+)",
    re.IGNORECASE,
)

_CAMEL = re.compile(r"(?<=[a-z0-9])(?=[A-Z])")


def words_of(identifier: str) -> list[str]:
    """Parte un identificador en sus palabras, sin importar el estilo."""
    spaced = _CAMEL.sub(" ", identifier)
    for separator in ("_", ".", "-"):
        spaced = spaced.replace(separator, " ")
    return [word.lower() for word in spaced.split() if word]


def spanish_words_in(identifier: str) -> list[str]:
    """Palabras españolas presentes en un identificador."""
    return [word for word in words_of(identifier) if word in SPANISH_WORDS]


def tracked_files() -> list[Path]:
    """Archivos de código bajo control de versiones."""
    patterns = ["*.go", "*.rs", "*.ts", "*.tsx", "*.py", "*.sql"]
    result = subprocess.run(
        ["git", "ls-files", *patterns], capture_output=True, text=True, check=True
    )
    paths = [Path(line) for line in result.stdout.splitlines() if line]
    # Se añaden los archivos nuevos aún sin seguimiento: la comprobación debe
    # avisar antes del commit, no después.
    untracked = subprocess.run(
        ["git", "ls-files", "--others", "--exclude-standard", *patterns],
        capture_output=True, text=True, check=True,
    )
    paths += [Path(line) for line in untracked.stdout.splitlines() if line]
    return [
        path
        for path in paths
        # Se excluye el código generado: su nombre lo decide la herramienta.
        if ".gen." not in path.name
        and "routeTree" not in path.name
        # Un archivo renombrado sigue en el índice con su nombre antiguo hasta
        # que se registra el cambio.
        and path.is_file()
    ]


def main() -> int:
    """Ejecuta la comprobación y devuelve el código de salida."""
    findings: list[str] = []
    files = tracked_files()

    for path in files:
        found = spanish_words_in(path.stem)
        if found:
            findings.append(f"  nombre de archivo  {path}  ({', '.join(found)})")

    for path in files:
        pattern = DECLARATIONS.get(path.suffix)
        if pattern is None:
            continue
        try:
            lines = path.read_text(encoding="utf-8").splitlines()
        except (OSError, UnicodeDecodeError):
            continue
        for number, line in enumerate(lines, start=1):
            match = pattern.match(line)
            if match is None:
                continue
            found = spanish_words_in(match.group(1))
            if found:
                findings.append(
                    f"  identificador      {path}:{number}  "
                    f"`{match.group(1)}`  ({', '.join(found)})"
                )

    for path in files:
        if path.suffix != ".sql":
            continue
        text = path.read_text(encoding="utf-8")
        for match in SQL_NAMES.finditer(text):
            found = spanish_words_in(match.group(1))
            if found:
                findings.append(
                    f"  nombre SQL         {path}  `{match.group(1)}`  ({', '.join(found)})"
                )

    print("Convención de idioma: código en inglés, comentarios en español")
    print(f"Revisados {len(files)} archivos de código.\n")

    if not findings:
        print("Convención respetada.")
        return 0

    print("\n".join(findings))
    print(f"\n{len(findings)} incumplimiento(s).")
    print("Identificadores, nombres de archivo y nombres de SQL van en INGLÉS.")
    print("Los comentarios, los mensajes de error y los textos de interfaz, en español.")
    return 1


if __name__ == "__main__":
    raise SystemExit(main())
