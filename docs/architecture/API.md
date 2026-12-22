# API

## 1. Alcance actual

**Fase 0.** Solo están publicadas las sondas de salud. Los módulos de negocio
se documentan en el contrato OpenAPI **antes** de implementarse.

Contrato: [`packages/contracts/openapi/metrocal-api.yaml`](../../packages/contracts/openapi/metrocal-api.yaml)

| Ruta | Método | Autenticación | Descripción |
|------|--------|---------------|-------------|
| `/healthz` | GET | no | Sonda de vida. No consulta dependencias. |
| `/readyz` | GET | no | Sonda de disponibilidad: PostgreSQL y motor. |

## 2. Convenciones

### Versionado

Las rutas de negocio llevan prefijo `/v1/`. Las sondas no se versionan.

Un cambio incompatible exige una versión nueva; no se rompe `/v1` en
producción.

### Formato

- Solicitudes y respuestas en JSON (`application/json; charset=utf-8`).
- Fechas en ISO 8601 con zona (`2026-12-22T14:30:00-06:00`).
- Números decimales como números JSON, no como cadenas.
- Identificadores como UUID en texto.

### Errores

Todos los errores usan RFC 9457 (`application/problem+json`):

```json
{
  "type": "https://metrocal.local/problems/solicitud_invalida",
  "title": "solicitud_invalida",
  "status": 400,
  "detail": "el campo `lectura` es obligatorio",
  "instance": "/v1/sessions/abc/measurements",
  "correlation_id": "9f2c1b…",
  "errors": [{ "field": "lectura", "message": "es obligatorio" }]
}
```

El `detail` **nunca** contiene trazas internas, SQL ni secretos. El detalle
técnico va al log, correlacionado por `correlation_id`.

| Código | Cuándo |
|--------|--------|
| 400 | solicitud mal formada |
| 401 | sin sesión válida |
| 403 | sesión válida sin permiso suficiente |
| 404 | el recurso no existe o no es visible para el solicitante |
| 409 | conflicto de concurrencia (versión desactualizada) |
| 422 | la solicitud es válida pero la operación no puede completarse |
| 429 | límite de solicitudes superado |
| 5xx | fallo del servidor; nunca se filtra el motivo al cliente |

### Correlación

Cada solicitud recibe un `X-Correlation-ID`. Si el cliente lo envía y tiene
forma segura (`[A-Za-z0-9_-]{1,64}`) se respeta; en caso contrario se genera
uno nuevo. **Un valor con caracteres de control se descarta**, para impedir la
inyección de entradas falsas en los registros.

El identificador se propaga a la llamada al motor y aparece en todos los logs
de la solicitud.

### Idempotencia

Las mutaciones aceptan `Idempotency-Key` (UUID). Repetir una operación con la
misma clave devuelve el resultado original sin ejecutarla de nuevo. Es el
mecanismo que permite a la cola offline reintentar sin duplicar mediciones.

### Paginación

Paginación por cursor en las colecciones grandes:

```
GET /v1/instruments?limit=50&cursor=eyJpZCI6…
```

Respuesta: `{ "items": [...], "next_cursor": "…" | null }`.

No se usa `offset` en colecciones que crecen: produce resultados
inconsistentes cuando hay inserciones concurrentes.

## 3. Seguridad del transporte

| Control | Implementación |
|---------|----------------|
| Sesión | cookie `HttpOnly`, `Secure`, `SameSite`; el frontend nunca lee el token |
| CSRF | cabecera `X-CSRF-Token` obligatoria en mutaciones |
| CORS | lista explícita de orígenes; comodín rechazado en producción |
| Límite de tasa | cubeta de tokens por IP en la API, más límites en el gateway |
| Cabeceras | `nosniff`, `DENY`, `no-referrer`, CSP restrictiva, `Permissions-Policy` |
| Tamaño | cuerpo acotado en el gateway (25 MB) y en el motor (2 MB) |

Detalle en [`../security/SECURITY.md`](../security/SECURITY.md).

## 4. Interfaz interna con el motor

Documentada por separado en
[`packages/contracts/openapi/engine-internal.yaml`](../../packages/contracts/openapi/engine-internal.yaml).

No es accesible desde Internet. El único cliente autorizado es la API de Go,
a través de `internal/platform/engine`.

## 5. Mantener el contrato vivo

- Un endpoint nuevo se añade primero al YAML de OpenAPI.
- Los mensajes del motor se describen en JSON Schema
  (`packages/contracts/schemas/`) con un ejemplo validado.
- `make contracts` valida esquemas, ejemplos y documentos OpenAPI; un contrato
  inválido detiene la integración continua.
