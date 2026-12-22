# ADR 0011 — Herramientas de Python fuera de `packages/`

- **Estado:** Aceptada
- **Fecha:** 2026-12-22

## Contexto

El enunciado describe la estructura del repositorio con `packages/` para
código compartido. Las herramientas de ingeniería inversa en Python no son
código compartido: no forman parte del entorno de producción y nunca las
consume otra aplicación.

## Decisión

Las herramientas de Python viven en `tools/reverse-engineering/`.
`packages/` queda reservado para contratos y código realmente compartido
entre aplicaciones (`packages/contracts/`).

Las pruebas transversales van en `tests/e2e/` y `tests/performance/`.

## Razón

`packages/` está declarado como espacio de trabajo de npm. Colocar ahí un
proyecto de Python mezclaría dos gestores de dependencias en el mismo árbol y
haría que `npm install` recorriera directorios que no le incumben.

Separar `tools/` también comunica la intención: lo que hay ahí **no se
despliega**.

## Consecuencias

**A favor:** la frontera entre lo que se despliega y lo que no es visible en
la estructura; los espacios de trabajo de npm quedan limpios.

**En contra:** la estructura se desvía ligeramente del esquema del enunciado.
La desviación queda registrada aquí y reflejada en `AGENTS.md` y en el
`README.md`.
