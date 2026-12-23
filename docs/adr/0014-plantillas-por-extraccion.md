# ADR 0014 — Plantillas de subproceso por extracción, nunca por invención

- **Estado:** Aceptada
- **Fecha:** 2026-12-23

## Contexto

Crear o modificar la estructura de un método exige hoy escribir variables y
fórmulas en el DSL una a una. Es trabajo experto y propenso a error, y la
revisión del dominio lo señaló como la mayor barrera de uso. La alternativa
obvia — una biblioteca de «bloques metrológicos» con fórmulas de libro de
texto — choca con la línea roja del proyecto: **no inventar reglas
metrológicas**. El método piloto demuestra que los libros reales se desvían
del GUM canónico; una plantilla «limpia» escrita por nosotros no sería una
regla aprobada por nadie.

## Decisión

**Una plantilla de subproceso solo puede nacer por extracción de una versión
de método existente en la instalación.** El metrólogo selecciona un conjunto
de variables, bloques y tablas de una versión; el sistema calcula el cierre de
dependencias; lo que queda fuera de la selección se declara como *entrada
requerida* de la plantilla. Las fórmulas viajan textualmente: la plataforma no
escribe ni una.

Al **aplicar** una plantilla sobre una versión borrador, sus variables se
insertan con `pending_approval = true`, las entradas requeridas que no existan
se crean como variables de entrada, y la operación entera es atómica con su
auditoría (`template.extract`, `template.apply`). Los conflictos de nombre se
rechazan, nunca se fusionan en silencio.

Las plantillas se almacenan en la base de datos de la instalación
(`metrocal.subprocess_template`, instantánea JSONB congelada con la versión de
origen registrada), **no en el repositorio**: su contenido procede de métodos
que pueden ser confidenciales.

## Alternativas descartadas

- **Biblioteca de plantillas canónicas escrita por el equipo (GUM, CIPM):**
  invención de reglas sin aprobación de Metrocal. Podrá existir en el futuro
  como plantillas *aprobadas por Metrocal*, usando este mismo mecanismo.
- **Plantillas como archivos del repositorio:** romperían la confidencialidad
  (las fórmulas del método piloto no se versionan en git).
- **Copiar versiones enteras (clonado):** ya existe, pero no compone: no se
  puede llevar «solo la densidad del aire» a otro método.

## Consecuencias

- Migración `00011_subprocess_templates.sql`.
- Tres acciones de auditoría nuevas; la política de roles existente ya cubre
  `/v1/templates` (escritura de metrólogo/admin).
- Una plantilla extraída de un método validado hereda la evidencia de su
  origen, pero **aplicarla no valida nada**: lo aplicado queda pendiente de
  aprobación y debe validarse contra el motor como cualquier borrador.
