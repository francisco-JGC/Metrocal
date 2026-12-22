# ADR 0006 — Arquitectura hexagonal verificada con pruebas

- **Estado:** Aceptada
- **Fecha:** 2026-12-22

## Contexto

La arquitectura hexagonal se documenta con facilidad y se erosiona con la
misma facilidad: basta un `import` conveniente para que el dominio pase a
depender de `pgx` y la separación quede en el diagrama.

## Decisión

Los límites se verifican con pruebas automáticas que leen los `import` de
cada paquete (`apps/api/internal/architecture/boundaries_test.go`):

| Regla | Prohibido |
|-------|-----------|
| `modules/*/domain` | `net/http`, `chi`, `pgx`, `database/sql`, `encoding/json` |
| `modules/*/app` | `net/http`, `chi`, `pgx`, `database/sql` |
| Entre módulos | importarse unos a otros |
| `platform/*` | depender de casos de uso de negocio |

`platform/server` es la única excepción declarada: es el ensamblador que
inyecta las dependencias.

## Alternativas descartadas

- **Solo documentar la regla:** no sobrevive a la presión de una entrega.
- **Una herramienta externa de análisis de arquitectura:** una dependencia
  más para algo que son cincuenta líneas de `go/parser`.
- **Módulos de Go separados por capa:** haría cumplir la regla por
  construcción, pero multiplica los `go.mod` y complica la refactorización.

## Consecuencias

**A favor:** cruzar un límite rompe la integración continua de inmediato,
con el archivo y el import concretos en el mensaje.

**En contra:** las reglas están codificadas como listas de prefijos y hay que
mantenerlas al añadir dependencias. Es trabajo consciente, que es
exactamente el punto.

**Si la prueba falla, se corrige el diseño; no se relaja la prueba.**
