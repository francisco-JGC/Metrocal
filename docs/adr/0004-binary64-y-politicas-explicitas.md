# ADR 0004 — IEEE 754 binary64 con políticas de redondeo explícitas

- **Estado:** Aceptada
- **Fecha:** 2026-12-22

## Contexto

El objetivo es reproducir los resultados que hoy produce Excel, dentro de
tolerancias aprobadas. Existe la tentación de "mejorar" la precisión usando
aritmética decimal o de mayor ancho.

## Decisión

La aritmética del evaluador es **IEEE 754 binary64**, la misma que usa Excel.
El redondeo no es implícito: cada versión de método declara una política
numérica versionada con modo de redondeo intermedio, de salida y precisión de
publicación.

Por omisión: **sin redondeo intermedio y sin redondeo de salida.**

## Alternativas descartadas

- **Aritmética decimal por omisión:** produciría resultados *distintos* de
  los del procedimiento vigente. Más precisión no es equivalencia; sería un
  cambio metrológico encubierto.
- **Redondear todos los intermedios a N decimales:** acumula sesgo y, sobre
  todo, oculta dónde se pierde precisión. Si un método lo requiere, debe
  declararlo.

## Consecuencias

**A favor:** el comportamiento es el mismo que el de la hoja de cálculo,
incluidos sus artefactos conocidos (`100,2 − 100 = 0,20000000000000284`). Eso
es lo que permite comparar contra casos históricos.

**En contra:** los resultados sin formatear contienen esos artefactos. Se
mitiga conservando por separado `raw_value` y `formatted_value` en la traza:
el valor autoritativo es el crudo y el formateado solo se usa para presentar.

La aritmética decimal queda contemplada en el contrato pero **no
implementada**. Se añadirá solo si un método concreto lo exige, documentando
por qué.
