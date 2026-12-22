# ADR 0012 — El vocabulario del DSL va en español

- **Estado:** Aceptada
- **Fecha:** 2026-12-22

## Contexto

La convención del repositorio es **código en inglés, comentarios en español**
(ver `AGENTS.md` §6). Los nombres del catálogo de funciones del DSL
(`promedio`, `redondear`, `desv_est_muestral`, `convertir`, `es_ausente`) son
literales de cadena dentro del código de Rust, de modo que una lectura
estricta de la convención exigiría traducirlos.

## Decisión

**Los nombres del catálogo de funciones del DSL se mantienen en español.**

El código que los implementa sigue la convención general y va en inglés: la
función `promedio` se resuelve dentro de `numeric_function`, con variables y
tipos en inglés.

## Razón

El catálogo **no es código: es interfaz de usuario**.

Quien escribe `promedio(lectura_1, lectura_2)` en el configurador de métodos
no es un desarrollador, es un metrólogo de Metrocal. Esa expresión se escribe
en un editor de fórmulas, se muestra en pantalla junto a su representación
matemática, aparece en la traza de auditoría y se lee durante una revisión
técnica. Para esa persona, `promedio` es tan parte del producto como la
etiqueta de un botón.

La convención ya reserva el español para la interfaz y para los mensajes de
error por el mismo motivo. El catálogo del DSL cae del mismo lado de la
frontera: lo leen y lo escriben los usuarios.

Las variables de los métodos (`masa_neta`, `lectura_patron`) las nombran los
propios usuarios y también estarán en español. Tener funciones en inglés y
variables en español dentro de la misma fórmula produciría expresiones
mestizas y difíciles de leer:

```
average(masa_neta, lectura_patron)     // mezcla
promedio(masa_neta, lectura_patron)    // coherente
```

## Alternativas descartadas

- **Traducir el catálogo a inglés:** haría el DSL coherente con el código y
  ajeno a quien lo usa. El beneficio sería para los desarrolladores, que no
  son los destinatarios del lenguaje.
- **Publicar alias en ambos idiomas:** duplicaría la superficie del catálogo,
  obligaría a decidir cuál es el nombre canónico en la traza y complicaría el
  autocompletado del editor sin resolver ningún problema real.

## Consecuencias

**A favor:** las fórmulas son legibles para el responsable metrológico, que es
quien debe poder auditarlas y aprobarlas sin intermediarios. Las expresiones
quedan en un solo idioma.

**En contra:** existe una excepción a la convención de idioma, y toda
excepción hay que recordarla. Se mitiga dejándola declarada en `AGENTS.md`
§6, que es el documento que cualquier agente lee antes de tocar el código.

**Regla operativa:** una función nueva del catálogo se nombra en español; el
código que la implementa, en inglés.
