# ADR 0013 — La identidad de una variable incluye su bloque

- **Estado:** Aceptada
- **Fecha:** 2026-12-23

## Contexto

La fase 2B introdujo bloques repetibles: colecciones de filas sobre las que se
ejecuta la misma fórmula (repetibilidad, excentricidad, linealidad). Sus
columnas conservan los nombres naturales de la hoja original — `indicacion` y
`sin_carga` existen tanto en repetibilidad como en excentricidad — porque son
los nombres que el metrólogo reconoce.

La restricción de unicidad heredada de la fase 2 era `(version_id, key)`. Al
cargar el método NI-MCIT-B-01 completo, el upsert de las columnas de
excentricidad **sobrescribió** las columnas homónimas de repetibilidad: el
bloque quedó vacío y el motor rechazó la definición.

## Decisión

**La identidad de una variable es `(versión, bloque, clave)`.**

- `method_variable.block_name` pasa a ser `NOT NULL DEFAULT ''`; la cadena
  vacía identifica a los escalares.
- La unicidad y el `ON CONFLICT` del upsert usan la terna completa; el upsert
  ya no puede mover una variable de bloque (el bloque es identidad, no dato).
- El borrado y el análisis de impacto reciben el bloque explícitamente
  (`DELETE /variables/{key}?block=...`).
- El impacto reconoce las dos formas de mención: `clave` sin calificar dentro
  del propio bloque y `bloque__clave` desde cualquier otra fórmula — el mismo
  nombre calificado con el que el motor publica la columna.

## Razón

La alternativa — prefijar las claves (`repetibilidad_indicacion`) — rompería
la correspondencia con la hoja original, duplicaría el calificador que el
motor ya añade (`bloque__columna`) y trasladaría al importador un problema
que es del modelo. El nombre natural por columna y la desambiguación por
bloque reflejan exactamente la semántica de las tablas estructuradas de Excel
de las que provienen (`tabla[[#This Row],[columna]]`).

## Consecuencias

- Migración `00005_block_scoped_keys.sql` (reversible).
- Dos columnas homónimas de bloques distintos son variables distintas con
  procedencia y fórmula propias.
- Un escalar y una columna pueden compartir clave; las fórmulas escalares solo
  ven al escalar y las filas del bloque resuelven primero sus columnas.
