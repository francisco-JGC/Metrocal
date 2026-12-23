# Guía de revisión metrológica — para Metrocal

**Fecha:** 23 de diciembre de 2026 · Propósito: que el responsable
metrológico revise y decida. **Nada de lo aquí descrito está aprobado.**

## 1. Qué revisar y con qué evidencia

| Material | Dónde |
|---|---|
| Las 4 discrepancias del libro original | abajo, con caso reproducible cada una |
| Golden master (14 casos) y comparación contra Excel | `GOLDEN_MASTER_REPORT.md`, `EXCEL_EQUIVALENCE_REPORT.md`; artefactos en `outputs/NI-MCIT-B-01/{validation-cases,excel-reference,comparison}/` |
| Reglas importadas (todas `pending_approval`) | panel web de la versión `fase2c-v1`: cada variable con su fórmula, procedencia (hoja!celda) y fórmula original |
| Preguntas metrológicas de la fase 1 (~15) | `docs/metrology/NI-MCIT-B-01/METROLOGICAL_QUESTIONS.md` (confidencial) |

## 2. Las cuatro discrepancias (decisión requerida)

Cada una conserva el comportamiento del libro, la evidencia del recálculo con
Microsoft Excel 16.108.3 y la regla configurable involucrada. Ninguna se
corrigió unilateralmente; cambiarlas = editar la fórmula en una versión
nueva del método desde la web y aprobarla.

### D1 · Escalón del factor k en la U expandida
- **Original**: `kU(E)!X23:X30` multiplican la u combinada del punto n por el
  k de la fila anterior; `X21/X22/X31` usan la propia.
- **Plataforma**: idéntico (variables `c_ku_e_x23..x30`).
- **Impacto cuantificado**: en el caso base, `X23` usa k=2 del punto 1 en vez
  del k del punto 2 (también 2): efecto nulo en los casos con ν_eff>20; con
  k distintos por punto (caso 07) la diferencia sería el cociente de los k.
- **Decisión**: ¿alinear X a W de su propia fila, o conservar?

### D2 · Rama alternativa de u(δmB) inconsistente entre puntos
- **Original**: puntos 1-3 rota (siempre "" con switch≠"Sí"); 4-10 correcta.
- **Plataforma**: fiel punto a punto (`comp_punto_n__u_dmb`).
- **Impacto**: nulo mientras `switch="Sí"` (valor vigente del libro).
- **Decisión**: ¿unificar la rama alternativa?

### D3 · Coeficientes CMC vacíos tratados como 0
- **Original**: `CMC!O6:Q8` vacíos participan como 0 (semántica Excel).
- **Plataforma**: constantes 0 anotadas; curvas L **coinciden** con Excel.
- **Decisión**: ¿confirmar los coeficientes o completarlos?

### D4 · El DISTINCT del libro pierde códigos con 10 puntos (nueva, fase 3)
- **Original**: con 10 puntos en uso, `Calibración!CS/CV/CW` produjo 9
  códigos; faltó el del punto 8 → su u(δmB) queda **vacía** y σ_b8=0.
- **Plataforma**: códigos como entrada explícita → calcula la contribución.
- **Evidencia**: `caso-03-diez-puntos` (reproducible: copiar el libro,
  escribir las entradas del caso, recalcular; `excel-reference/caso-03-*.expected.json`).
- **Impacto cuantificado**: σ_b8 = 0 (libro) frente a 5.4e-11 g (plataforma)
  en el caso dado; el efecto sobre U del punto 8 es menor pero existe.
- **Decisión**: ¿cuál es el comportamiento correcto? Esta es la única
  discrepancia donde el libro OMITE una contribución física.

## 3. Lo que la coincidencia con Excel NO cubre

- La comparación es a 15 cifras significativas (límite de extracción de
  Excel), no bit a bit.
- Las tolerancias usadas son diagnósticas, no criterios de aceptación.
- Los casos son sintéticos: Metrocal debería añadir casos históricos reales
  bajo su procedimiento antes de aprobar.
