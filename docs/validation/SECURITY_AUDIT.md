# Revisión de integridad y seguridad — fase 3

**Fecha:** 23 de diciembre de 2026 · Alcance: plataforma local del piloto,
con datos sintéticos. Sin ataques a sistemas externos.

## Verificado

| Área | Estado | Evidencia |
|---|---|---|
| Autenticación | ✅ | bcrypt; login opaco ante credenciales inválidas; límite de tasa dedicado en la pasarela (503 verificado) |
| Autorización | ✅ | política por rol en el dominio con pruebas; verificada por HTTP (401/403/200) y por E2E (auditor no escribe) |
| Sesiones | ✅ | ficha HMAC-SHA256 en cookie HttpOnly+SameSite=Lax; expiración 12 h verificada por prueba unitaria |
| CSRF | ✅ | SameSite=Lax impide enviar la cookie en POST entre sitios; mutaciones solo JSON; CORS restringido a orígenes configurados |
| Acceso a documentos | ✅ | la descarga del PDF pasa por la sesión y la política; el hash SHA-256 del registro coincide con el descargado (verificado) |
| Identidad del auditor | ✅ | SIEMPRE desde la sesión verificada (`platform/identity`); nunca de un dato del cliente |
| **Transacciones** | ✅ corregido en esta fase | mutación de negocio + evento de auditoría en UNA transacción (`WithinTransaction` + querier por contexto); si la auditoría falla, la operación se revierte |
| Inmutabilidad de versiones | ✅ | `requireEditable` + restricciones en base |
| Ejecuciones históricas | ✅ | runs append-only; comparaciones y certificados leen de lo persistido |
| **Cadena de auditoría** | ✅ corregido en esta fase | el mutex en proceso no bastaba: dos transacciones podían leer el mismo último hash y bifurcar. Arreglo: `pg_advisory_xact_lock` mantenido hasta el commit. Verificado: 12 escrituras concurrentes, 0 bifurcaciones |
| DSL | ✅ | sin eval; parser con MAX_DEPTH=128; presupuesto de nodos en ejecución; motor y PDF solo en red interna (humo lo verifica) |
| Consultas | ✅ | 100 % sqlc parametrizado |

## Hallazgos abiertos

1. **Revocación de sesión**: las fichas HMAC son sin estado; no pueden
   revocarse antes de su expiración (12 h). Mitigación propuesta: lista de
   revocación o rotación de la clave de firma. Riesgo bajo en el piloto.
2. **Dependencias del frontend**: `npm audit` reporta 10 avisos — crítico
   `tinypool` (solo herramienta de pruebas, no llega al navegador) y alto
   `dompurify` vía `monaco-editor` (el editor de fórmulas; la corrección
   exige monaco 0.53, cambio mayor). Plan: actualizar monaco en la siguiente
   iteración. `govulncheck` del backend: solo avisos de la stdlib de Go
   corregidos en 1.26 (actualización de toolchain pendiente).
3. **La cadena de hashes no impide modificaciones privilegiadas**: un
   superusuario de la base podría reescribir tabla y cadena completa. La
   cadena detecta alteraciones parciales; la protección total exigiría
   anclaje externo (p. ej. publicación periódica del último hash).
4. **Eventos históricos del desarrollo**: la base local contiene bifurcaciones
   previas al arreglo (y eventos del antiguo smoke test). En producción la
   bitácora nace limpia; el smoke test ya no inserta eventos.
