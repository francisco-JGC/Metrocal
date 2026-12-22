# ADR 0008 — Auditoría append-only con encadenamiento por hash

- **Estado:** Aceptada
- **Fecha:** 2026-12-22

## Contexto

La bitácora de auditoría es la prueba de qué ocurrió y quién lo hizo. Decir
"es inmutable porque está en PostgreSQL" sería falso: cualquiera con
privilegios suficientes puede modificar una fila.

## Decisión

Tres controles combinados sobre `metrocal.audit_event`:

1. **Disparadores** que rechazan `UPDATE` y `DELETE`.
2. **Permisos**: el rol de la aplicación solo recibe `INSERT` y `SELECT`.
3. **Encadenamiento por hash**: cada registro guarda `previous_hash` y
   `entry_hash`. Una manipulación que esquive los dos controles anteriores
   rompe la cadena y es detectable.

La comprobación de humo verifica que `UPDATE` y `DELETE` fallan.

## Alternativas descartadas

- **Solo permisos:** un error de configuración los anula sin dejar rastro.
- **Solo disparadores:** un superusuario los desactiva sin dejar rastro.
- **Tabla de auditoría en un sistema externo (almacenamiento WORM, workbook
  mayor gestionado):** mayor garantía, pero añade un servicio de
  infraestructura que hoy no está justificado. Queda como opción si la
  acreditación lo exige.

## Consecuencias

**A favor:** tres capas independientes; una manipulación exige vencer las
tres y aun así deja la cadena rota.

**En contra, y declarado explícitamente:** un atacante con acceso de
superusuario y tiempo suficiente podría reescribir la cadena completa. La
defensa frente a ese escenario es operativa —exportación periódica de la
chain a un medio independiente— y queda pendiente de la fase de despliegue.

**No se afirmará que un registro es inmutable solo porque está almacenado en
PostgreSQL.**
