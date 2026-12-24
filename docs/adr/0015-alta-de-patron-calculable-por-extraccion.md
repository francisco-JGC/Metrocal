# ADR 0015 — Alta de patrón calculable por extracción de BD Patron

- **Estado:** Aceptada
- **Fecha:** 2026-12-24

## Contexto

El método necesita dos cosas de cada masa patrón: su **ficha de catálogo**
(identidad, trazabilidad, próxima calibración — no infiere en resultados) y
sus **valores metrológicos** en la tabla de referencia `tblbd_patronmasa`
(masa convencional, incertidumbres, mpe, densidad — sí infieren). En el libro
original, el laboratorio teclea lo primero más unos pocos valores del
certificado del patrón, y la hoja BD Patron **deriva** el resto con sus
propias tablas: mpe por clase OIML (`tolerancia`), densidad por material
(`tblDensidadPatron`), masa convencional, deriva y límites de uso. Sin esa
derivación, dar de alta una masa en la plataforma exigía teclear a mano
valores que nadie debería calcular de cabeza.

## Decisión

Un único alta («masa patrón calculable») que recibe exactamente lo que se
teclea en BD Patron y deriva el resto **con las fórmulas extraídas de la fila
tipo de esa hoja** (fila 15), documentadas en
`docs/metrology/NI-MCIT-B-01/PATTERN_DATA_FLOW.md`. En una transacción: la
fila entra en `tblbd_patronmasa` de la versión elegida (editable), la ficha
entra en el catálogo `method_pattern`, y la bitácora conserva entradas y
derivados. La tabla de densidades del libro se importa como
`tbl_densidadpatron` (`scripts/load-density-table.py`).

Divergencia deliberada y única frente al libro: donde el original degrada en
silencio (material desconocido → densidad 0; nominal o clase fuera de tabla →
`#N/A`), el alta se **rechaza** con el motivo. Rechazar no inventa reglas;
degradar en silencio sí esconde errores.

## Consecuencias

- El puerto `PatternCatalog` del módulo de métodos gana `CreateEntry`; el
  ensamblador (`platform/server`) sigue siendo el único punto de unión entre
  módulos.
- La derivación es una función pura del dominio con prueba dorada: las
  entradas de una masa real reproducen exactamente su fila del libro.
- La regla de derivación queda **pendiente de ratificación por Metrocal**
  (P-31): si el laboratorio decide otra cosa, la función es el único punto a
  tocar y la bitácora distingue lo tecleado de lo derivado.
