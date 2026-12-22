# Despliegue

> **Estado: solo entorno de desarrollo local.** El despliegue en producción
> **no está autorizado ni configurado**. Este documento describe lo que
> funciona hoy y lo que falta decidir.

## 1. Desarrollo local

### Requisitos

Docker 24+ y Docker Compose v2.20+. Node, Go, Rust y uv son opcionales: las
tareas de `make` pueden ejecutarse en contenedores.

### Arranque

```bash
make env       # genera .env con secretos aleatorios
make install   # dependencias de Node
make up        # construye y levanta todos los servicios
make smoke     # comprueba la cadena completa
```

### Servicios

| Servicio | Imagen | Puerto en el anfitrión |
|----------|--------|------------------------|
| `gateway` | nginx:1.27-alpine | 8080 (`GATEWAY_HOST_PORT`) |
| `web` | compilada localmente | — |
| `api` | compilada localmente | — |
| `engine` | compilada localmente | **ninguno** |
| `postgres` | postgres:18-alpine | 5432 (`POSTGRES_HOST_PORT`) |
| `storage` | adobe/s3mock:4.0.0 | 9000 (`S3_HOST_PORT`) |
| `migrate` | compilada localmente | un solo uso |
| `otel-collector` | perfil `observability` | — |

Si un puerto está ocupado, redefina la variable correspondiente en `.env`:
los servicios siguen comunicándose por la red interna sin cambios.

### Operaciones habituales

```bash
make logs            # registros de todos los servicios
make ps              # estado
make migrate-status  # estado de las migraciones
make psql            # sesión psql
make down            # detener conservando datos
make clean           # detener y BORRAR volúmenes
```

## 2. Imágenes de contenedor

| Imagen | Base final | Usuario | Notas |
|--------|-----------|---------|-------|
| API | `gcr.io/distroless/static-debian12:nonroot` | `nonroot` | binario estático, sin shell |
| Motor | `debian:bookworm-slim` | `motor` (uid 10001) | solo lectura, `no-new-privileges` |
| Web | `nginx:1.27-alpine` | nginx | archivos estáticos |

Las imágenes sin shell no pueden usar `curl` en su sonda de salud: por eso
tanto la API como el motor aceptan `--health-check` y se comprueban a sí
mismos.

## 3. Configuración

Toda la configuración viene de variables de entorno (`.env.example` es la
plantilla). **La configuración se valida al arrancar**: un valor inválido
detiene el proceso en lugar de dejarlo en un estado inseguro.

Verificaciones adicionales en producción (`METROCAL_ENV=production`):

- `SESSION_COOKIE_SECURE` debe ser `true`;
- `API_CORS_ALLOWED_ORIGINS` es obligatoria y **no admite comodín**;
- `ENGINE_INTERNAL_TOKEN` y `SESSION_SIGNING_KEY` deben tener al menos 32
  caracteres.

Están cubiertas por pruebas en `internal/platform/config/config_test.go`.

## 4. Migraciones

Se ejecutan en un contenedor de un solo uso con Goose, antes de arrancar la
API (`depends_on: service_completed_successfully`).

En producción deberán ejecutarse como paso explícito del despliegue, con
copia de seguridad previa verificada. **Una migración ya aplicada no se
edita**: se corrige con una migración nueva.

## 5. Pendiente de decidir y autorizar

| Tema | Estado |
|------|--------|
| Entorno de producción (nube o local) | **sin decidir** |
| Terminación TLS y gestión de certificados | **sin configurar** |
| Almacenamiento de objetos definitivo | **sin decidir** — ver `adr/0009` |
| Backend de telemetría | **sin decidir** |
| Estrategia de copias de seguridad y prueba de restauración | **sin definir** |
| Gestión y rotación de secretos | **sin definir** |
| Generación de PDF con Chromium | **sin implementar** (fase 7) |
| Registro de imágenes de contenedor | **sin definir** |
| Procedimiento de reversión | **sin definir** |

**No se realizará ningún despliegue de producción sin autorización explícita
de Metrocal.**

## 6. Checklist previo a un despliegue (borrador)

Cuando llegue el momento, ningún despliegue debería ocurrir sin:

1. Todas las comprobaciones de integración continua en verde.
2. Copia de seguridad de la base de datos **verificada mediante restauración**.
3. Secretos de producción generados, distintos de los de desarrollo.
4. TLS activo y `SESSION_COOKIE_SECURE=true`.
5. `API_CORS_ALLOWED_ORIGINS` con los orígenes reales, sin comodín.
6. Migraciones revisadas y con `Down` probado.
7. Procedimiento de reversión escrito y ensayado.
8. Ventana de mantenimiento acordada con Metrocal.
9. Autorización explícita por escrito.
