# ADR 0001 — Monorepositorio con cuatro tecnologías

- **Estado:** Aceptada
- **Fecha:** 2026-12-22

## Contexto

La plataforma combina React, Go, Rust y Python. Los contratos entre el
backend y el motor cambian a la vez que el código de ambos lados.

## Decisión

Un único repositorio con `apps/`, `engine/`, `packages/`, `tools/`,
`infrastructure/` y `docs/`. Cada aplicación mantiene sus propias
dependencias, configuración y pruebas.

Los contratos compartidos (JSON Schema, OpenAPI y tipos TypeScript) viven en
`packages/contracts/`, de modo que un cambio de contrato y sus tres
implementaciones entran en el mismo cambio.

## Alternativas descartadas

- **Repositorios separados:** sincronizar un cambio de contrato exigiría
  coordinar tres repositorios y versionar un paquete intermedio. Para un
  equipo pequeño es coste puro.
- **Monorepositorio con herramienta de orquestación (Nx, Turborepo):** añade
  una capa de configuración que hoy no resuelve ningún problema real. `make`
  y los espacios de trabajo de npm bastan.

## Consecuencias

**A favor:** un cambio atómico abarca contrato, backend, motor y frontend; la
integración continua ve el conjunto completo.

**En contra:** el repositorio es más grande y la integración continua debe
cachear cuatro ecosistemas. Se mitiga con trabajos independientes y caché por
ecosistema.
