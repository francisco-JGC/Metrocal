# Experiencia simplificada y complejidad innecesaria

**Fecha:** 23 de diciembre de 2026.

## Lo implementado en esta revisión

### Técnico: calibración paso a paso (`/calibrate/:versión`)
Etapas en orden metrológico — Identificación → Condiciones ambientales →
Patrones → Puntos de calibración → Repetibilidad → Excentricidad →
Resultados — con ayuda contextual por etapa y por campo, **nombres
metrológicos en lugar de identificadores** (la tabla de patrones dice «Código
del patrón», no `comp_punto_1__codigo`), columnas calculadas marcadas y no
editables, autoguardado, y la traza matemática plegada bajo «avanzado». El
técnico solo introduce datos legítimos; jamás ve DSL, AST ni celdas de Excel.

### Metrólogo: el método por subprocesos (`/subprocess/:versión`)
Las 495 variables organizadas en los 12 subprocesos comprensibles; por
variable: nombre en español, descripción metrológica, **ecuación en KaTeX**,
dependencias con nombre, unidad, valor de ejemplo de la última ejecución,
procedencia como evidencia y acceso al editor avanzado. El DSL queda como
herramienta adicional, no como interfaz principal.

### Fuente única de la semántica
`semantics.py` genera: descripciones de la configuración (API), el módulo TS
de la web y el catálogo. Un solo lugar que corregir cuando Metrocal confirme
los significados pendientes.

## Complejidad técnica innecesaria identificada

1. **Identificadores posicionales (`c_ku_e_x23`) en superficies de usuario**
   — resuelto con la capa semántica; permanecen solo como ancla verificable
   en procedencia y auditoría.
2. **La portada «fase 0»** — ya sustituida (fase 4).
3. **Duplicidad de vistas de resultados** (laboratorio vs captura): ambas
   legítimas (metrólogo vs técnico) pero conviene unificar el componente de
   resultados por punto. Pendiente menor.
4. **UnidadPatron como entrada separada** cuando el original la deriva
   (=UnidadEscala): candidata a derivarse también aquí tras confirmación de
   Metrocal (hoy exige capturar dos veces lo mismo).
5. **El grafo completo de 495 nodos** es ilegible sin foco; el foco por
   vecindario existe, pero la vista por subprocesos es ahora la puerta de
   entrada comprensible, y el grafo queda como herramienta de análisis.
6. **Métodos DEMO-E2E-\*** acumulados por las pruebas en el entorno de
   desarrollo: ruido; la demo debe partir de base recién sembrada (no existe
   borrado de métodos, decisión deliberada de inmutabilidad).

## Lo que NO se tocó (a propósito)

El motor Rust, las fórmulas, el orden de evaluación y los casos del golden
master: la representación comprensible es una CAPA sobre la representación
ejecutable, nunca un reemplazo. Regresión matemática tras esta revisión: ver
informe final.
