# ADR 0003 — DSL propio restringido en lugar de un evaluador existente

- **Estado:** Aceptada
- **Fecha:** 2026-12-22

## Contexto

Los métodos de calibración se configuran desde la interfaz: un usuario
autorizado escribe fórmulas que el sistema ejecuta. Esas fórmulas son, por
definición, entrada de usuario.

## Decisión

Un lenguaje propio, restringido y declarativo, con lexer, parser, AST y
validación semántica en `calculation-dsl`.

El lenguaje solo admite literales, referencias a variables declaradas,
funciones de un catálogo autorizado y un conjunto fijo de operadores. El
analizador léxico rechaza cualquier carácter fuera de la gramática.

## Alternativas descartadas

- **`eval` o un intérprete de propósito general (Lua, Rhai, Python
  embebido):** ejecutar código escrito por un usuario, aunque sea
  autenticado, es una superficie de ataque que no se puede acotar del todo.
  Además, un lenguaje de propósito general permite efectos secundarios y
  bucles, lo que rompe el determinismo y la acotación del tiempo de
  ejecución.
- **Una biblioteca de expresiones matemáticas existente:** resuelve el
  análisis, pero no el resto: validación de unidades, grafo de dependencias,
  políticas de redondeo versionadas, distinción entre ausente y cero, y traza
  por operación. Adaptarla costaría tanto como escribir el analizador.

## Consecuencias

**A favor:** superficie de ataque mínima, ejecución acotada en profundidad,
nodos y tiempo; errores con posición exacta en el texto; el mismo AST sirve
para evaluar, para dibujar el grafo y para representar la fórmula en KaTeX.

**En contra:** hay que escribir y mantener el analizador, y cada función
nueva del catálogo es trabajo explícito. Se considera coste aceptable: es
justamente donde queremos control total.

## Nota adicional

Las referencias de hoja de cálculo (`A1`, `B23`) se rechazan como
identificadores. La procedencia documental se conserva en el campo
`provenance` de cada variable, como evidencia, nunca como mecanismo de
resolución.
