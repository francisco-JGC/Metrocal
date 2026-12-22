# ADR 0010 — TypeScript 5.9 y oxlint en el frontend

- **Estado:** Aceptada
- **Fecha:** 2026-12-22

## Contexto

La plantilla actual de Vite propone TypeScript 7.x (el compilador nativo) y
oxlint como linter por omisión.

## Decisión

1. **TypeScript 5.9**, no 7.x. El compilador nativo es prometedor, pero el
   ecosistema que usamos —shadcn/ui, los complementos de TanStack Router, las
   augmentaciones de tipos de Vitest— todavía no lo respalda por completo. En
   un sistema crítico no se adopta un compilador recién portado para ahorrar
   segundos de compilación.
2. **oxlint**, no ESLint. Es el linter de la plantilla, es órdenes de
   magnitud más rápido y cubre las reglas que necesitamos (corrección,
   TypeScript, React, accesibilidad, importaciones). Se complementa con
   Prettier para el formato.
3. **Vitest 5**, porque Vitest 3 arrastra su propia copia de Vite 7 y produce
   un conflicto de tipos con Vite 8.
4. Los matchers de `jest-dom` y `vitest-axe` se registran explícitamente con
   `expect.extend`: los atajos de autorregistro todavía no son compatibles
   con Vitest 5.

## Alternativas descartadas

- **Adoptar TypeScript 7:** se reevaluará cuando el ecosistema lo respalde.
- **Volver a ESLint:** añadiría configuración y tiempo de ejecución sin
  resolver ningún problema actual.

## Consecuencias

**A favor:** la cadena de herramientas es estable y rápida; `tsc -b`, oxlint
y Vitest pasan sin advertencias.

**En contra:** hay que revisar periódicamente si TypeScript 7 ya es viable.
Las dos adaptaciones de Vitest 5 (registro manual de matchers, augmentación
de tipos en `src/test/vitest.d.ts`) están comentadas en el código con su
motivo, para poder retirarlas cuando dejen de hacer falta.
