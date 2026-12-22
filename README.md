# Metrocal — Plataforma de gestión metrológica

Plataforma empresarial para la gestión de calibraciones: captura de mediciones
en campo, cálculo de incertidumbre con un motor propio, trazabilidad completa y
emisión de certificados.

> **Estado: fase 0 completada.** La arquitectura base está operativa y
> verificada. **No hay ningún método de calibración validado ni aprobado**, y
> por tanto esta instalación no emite certificados oficiales.

---

## Arquitectura en una pantalla

```
                 ┌──────────────────────────────┐
  Navegador ───▶ │  Nginx (gateway, puerto 8080)│
  / PWA móvil    └───────────┬──────────┬───────┘
                             │          │
                   /api/*    │          │   /*
                             ▼          ▼
                  ┌────────────────┐  ┌──────────────────┐
                  │  API (Go)      │  │  Web (React PWA) │
                  │  hexagonal     │  └──────────────────┘
                  └───┬────────┬───┘
         contrato     │        │   SQL tipado (sqlc + pgx)
         JSON interno │        ▼
                      │   ┌──────────────┐
                      │   │ PostgreSQL   │
                      ▼   └──────────────┘
          ┌──────────────────────────┐
          │ Motor de cálculo (Rust)  │  ← red interna, nunca público
          │ DSL · grafo · traza      │
          └──────────────────────────┘
```

- El frontend habla **solo** con la API pública de Go.
- El motor de cálculo es interno, autenticado y versionado. **No** accede a la
  base de datos: recibe todo lo necesario en cada solicitud, lo que permite
  reproducir una ejecución histórica.
- La lógica matemática vive en un único lugar: el motor. No se duplica en Go ni
  en React.

Detalle completo en [`docs/architecture/ARCHITECTURE.md`](docs/architecture/ARCHITECTURE.md).

---

## Requisitos

| Herramienta | Versión | Obligatoria |
|-------------|---------|-------------|
| Docker + Docker Compose | 24+ / v2.20+ | Sí |
| Node.js | 22+ | Para desarrollo del frontend |
| Go | 1.25+ | Para desarrollo nativo del backend |
| Rust | 1.98 | Para desarrollo del motor |
| uv | 0.5+ | Para las herramientas de Python |

Go, Rust y uv son opcionales: `make` puede ejecutar sus tareas dentro de
contenedores (`CONTAINER=1`, valor por omisión).

---

## Arranque del entorno local

```bash
# 1. Genera .env con secretos aleatorios (no se versiona)
make env

# 2. Instala las dependencias de Node del monorepositorio
make install

# 3. Levanta todos los servicios y aplica las migraciones
make up

# 4. Comprueba la cadena completa: gateway -> API -> PostgreSQL y motor
make smoke
```

Servicios publicados en el host:

| Servicio | URL |
|----------|-----|
| Aplicación (a través del gateway) | http://localhost:8080 |
| API | http://localhost:8080/api/healthz |
| PostgreSQL | `localhost:5432` |
| Almacenamiento S3 (doble de desarrollo) | http://localhost:9000 |

El motor de cálculo **no publica ningún puerto**: solo es alcanzable desde la
red interna de Docker.

### Desarrollo del frontend con recarga en caliente

```bash
make web-dev     # http://localhost:5173, con proxy a /api
```

---

## Comandos frecuentes

```bash
make help              # catálogo completo de tareas

make lint              # linting y formato de todo el repositorio
make test              # pruebas de todo el repositorio
make contracts         # JSON Schema, ejemplos y OpenAPI
make check             # lint + test

make migrate           # aplica las migraciones pendientes
make migrate-status    # estado de las migraciones
make sqlc              # regenera el acceso tipado a PostgreSQL

make engine-bench      # benchmarks reproducibles del núcleo
make logs              # registros de todos los servicios
make down              # detiene el entorno
make clean             # detiene y BORRA los volúmenes
```

---

## Estructura del repositorio

| Ruta | Contenido |
|------|-----------|
| `apps/web/` | Frontend React + TypeScript, organizado por *features* |
| `apps/api/` | Backend Go: monolito modular con arquitectura hexagonal |
| `engine/` | Motor de cálculo en Rust (workspace de seis crates) |
| `packages/contracts/` | JSON Schema, OpenAPI y tipos TypeScript compartidos |
| `tools/reverse-engineering/` | Utilidades Python de ingeniería inversa |
| `tests/` | Pruebas end-to-end y de rendimiento |
| `infrastructure/` | Docker, Nginx y observabilidad |
| `docs/` | Documentación y decisiones arquitectónicas (ADR) |

---

## Documentación

| Tema | Documento |
|------|-----------|
| Reglas para agentes y personas | [`AGENTS.md`](AGENTS.md) |
| Arquitectura general | [`docs/architecture/ARCHITECTURE.md`](docs/architecture/ARCHITECTURE.md) |
| Modelo de dominio | [`docs/domain/DOMAIN.md`](docs/domain/DOMAIN.md) |
| Requisitos | [`docs/REQUIREMENTS.md`](docs/REQUIREMENTS.md) |
| Motor de cálculo y DSL | [`docs/architecture/CALCULATION_ENGINE.md`](docs/architecture/CALCULATION_ENGINE.md) |
| Precisión numérica | [`docs/metrology/NUMERICAL_PRECISION.md`](docs/metrology/NUMERICAL_PRECISION.md) |
| Base de datos | [`docs/architecture/DATABASE.md`](docs/architecture/DATABASE.md) |
| API | [`docs/architecture/API.md`](docs/architecture/API.md) |
| Seguridad | [`docs/security/SECURITY.md`](docs/security/SECURITY.md) |
| Sincronización offline | [`docs/architecture/OFFLINE_SYNC.md`](docs/architecture/OFFLINE_SYNC.md) |
| Pruebas | [`docs/testing/TESTING.md`](docs/testing/TESTING.md) |
| Despliegue | [`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md) |
| Hoja de ruta | [`docs/roadmap/ROADMAP.md`](docs/roadmap/ROADMAP.md) |
| Decisiones arquitectónicas | [`docs/adr/`](docs/adr/) |

---

## Advertencias

- **Ningún método está validado.** El motor ejecuta definiciones genéricas; no
  contiene todavía ninguna regla metrológica de Metrocal.
- **No se emiten certificados oficiales** hasta que Metrocal valide y apruebe
  el método correspondiente.
- **Los archivos confidenciales no se versionan.** Los libros de Excel
  originales van en `tools/reverse-engineering/data/raw/`, excluido por
  `.gitignore`.

---

## Licencia

Software propietario. Uso interno de Metrocal.
