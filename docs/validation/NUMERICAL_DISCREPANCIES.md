# Discrepancias numéricas y del libro original

**Fecha:** 23 de diciembre de 2026. Ninguna se corrige en silencio: cada una
queda aquí, con su mecanismo, a la espera de decisión metrológica de Metrocal
(modificables después mediante una versión aprobada del método).

## Del libro original (detectadas en fase 2C, confirmadas en fase 3)

1. **Escalón del factor k en la U expandida**: `X23:X30` de kU(E) multiplican
   la u combinada del punto n por el k de la **fila anterior** (`W22:W29`),
   mientras `X21`, `X22` y `X31` usan la propia. Implementado fielmente; el
   recálculo con Excel lo confirma (los valores coinciden).
2. **Rama alternativa de u(δmB) inconsistente entre puntos**: en los puntos
   1-3 está rota (VLOOKUP sobre `rango*1000` → siempre error → "") y en los
   4-10 es `VLOOKUP(...)*1000`. Reproducido punto a punto.
3. **Coeficientes CMC vacíos** (`O6:Q8`): participan como 0 en la aritmética
   (semántica de celda vacía de Excel). Materializados como constante 0
   anotada; las curvas L calculadas coinciden con Excel.

## Nueva (fase 3, hallada por el recálculo con Excel)

4. **La lista DISTINCT del libro pierde códigos con 10 puntos**: en el caso
   de 10 puntos, `Calibración!CS/CV/CW` (el truco
   `LOOKUP(2,1/(COUNTIF…))`) produjo solo 9 códigos: faltó el del punto 8.
   Consecuencia en el libro: la contribución de empuje de ese punto queda
   **vacía** y σ_b del punto vale 0. La plataforma recibe los códigos como
   entrada y calcula la contribución. **Decisión pendiente de Metrocal**:
   ¿el comportamiento correcto es el del libro (omitir) o el de la
   plataforma (calcular)? Caso reproducible: `caso-03-diez-puntos`.

## Observaciones numéricas (sin efecto en resultados)

- **ν_eff a un ULP** (5 casos): rel ≤ 3e-15 en `G51/G53` por orden de
  evaluación binaria en `u⁴/h42`; el factor k resultante coincide siempre.
- La igualdad `ausente == ""` y el orden entre tipos (número < texto <
  lógico) reproducen la semántica de Excel que el método ejercita; un
  ausente **nunca** es igual a cero.
