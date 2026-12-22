# Criterios de aceptación — Fase 0

Cada criterio indica cómo se comprueba y el resultado obtenido el
**22 de diciembre de 2026**.

## 1. Estructura y herramientas

| # | Criterio | Comprobación | Resultado |
|---|----------|--------------|-----------|
| 1.1 | Monorepositorio con la estructura acordada | inspección del árbol | ✅ |
| 1.2 | Repositorio Git inicializado | `git status` | ✅ |
| 1.3 | React + TypeScript + Vite operativos | `npm run web:build` | ✅ |
| 1.4 | Tailwind CSS v4 y shadcn/ui configurados | `components.json`, tokens en `src/styles/index.css` | ✅ |
| 1.5 | Frontend organizado Feature First | inspección de `apps/web/src` | ✅ |
| 1.6 | Backend Go inicializado | `go build ./...` | ✅ |
| 1.7 | Límites hexagonales definidos **y verificados** | `go test ./internal/architecture/...` | ✅ |
| 1.8 | Cargo workspace del motor con seis crates | `cargo build` | ✅ |
| 1.9 | Proyecto Python de ingeniería inversa | `uv run pytest` | ✅ |
| 1.10 | PostgreSQL, sqlc, pgx y migraciones configurados | `make migrate-status` | ✅ |
| 1.11 | Docker y Docker Compose operativos | `make up` | ✅ |
| 1.12 | Contratos iniciales backend ↔ motor | `make contracts` | ✅ |
| 1.13 | Health checks implementados | `make smoke` | ✅ |
| 1.14 | Linting y formato configurados | `make lint` | ✅ |
| 1.15 | Pruebas básicas de infraestructura | `make smoke` | ✅ |
| 1.16 | Pipelines de integración continua | `.github/workflows/` | ✅ definidos, sin ejecutar en GitHub |
| 1.17 | Documentación arquitectónica | `docs/` | ✅ |
| 1.18 | `AGENTS.md` y `CLAUDE.md` | inspección | ✅ |
| 1.19 | Archivo de entorno de ejemplo | `.env.example` | ✅ |
| 1.20 | Interfaz base responsive | `apps/web/src/components/layout` | ✅ |
| 1.21 | Infraestructura inicial de PWA | manifiesto y service worker generados en el build | ✅ |
| 1.22 | Compilación, linting y pruebas verificadas | ver sección 3 | ✅ |
| 1.23 | Arranque del entorno documentado | `README.md`, `make help` | ✅ |
| 1.24 | Decisiones arquitectónicas registradas | `docs/adr/` (11 ADR) | ✅ |

## 2. Comportamiento verificado extremo a extremo

`make smoke` — 10 comprobaciones, todas superadas:

1. El gateway sirve el frontend.
2. La API responde a `/healthz`.
3. La API reporta disponibilidad global.
4. PostgreSQL es alcanzable desde la API.
5. El motor es alcanzable desde la API.
6. **El motor NO es alcanzable desde el anfitrión.**
7. Las migraciones crearon `metrocal.audit_event`.
8. La bitácora rechaza `UPDATE`.
9. La bitácora rechaza `DELETE`.
10. La sonda interna del binario de la API responde.

Verificaciones adicionales ejecutadas a mano contra el entorno en marcha:

- Una ejecución real del motor devolvió
  `error_indicacion = 0.20000000000000284` para `100.2 − 100`, el artefacto
  esperado de `binary64`, con traza completa y sustitución de valores.
- Esa respuesta real **valida contra el JSON Schema publicado** y se conserva
  como ejemplo del contrato.
- Una llamada sin token al motor devuelve `401`.

## 3. Resultados de las pruebas

| Componente | Comando | Resultado |
|------------|---------|-----------|
| Motor (Rust) | `cargo test --workspace` | **72 pruebas, 0 fallos** |
| Motor — formato | `cargo fmt --all --check` | sin diferencias |
| Motor — linting | `cargo clippy --all-targets -- -D warnings` | sin advertencias |
| Motor — benchmarks | `cargo bench --no-run` | compilan |
| Backend (Go) | `go test -race ./...` | **23 pruebas (26 con subpruebas), 0 fallos** |
| Backend — vet | `go vet ./...` | sin hallazgos |
| Frontend | `vitest run` | **8 pruebas, 0 fallos** |
| Frontend — tipado | `tsc -b` | sin errores |
| Frontend — linting | `oxlint` | sin hallazgos |
| Frontend — build | `vite build` | correcto, con service worker |
| Python | `pytest` | **20 pruebas, 0 fallos** |
| Python — linting | `ruff check` + `ruff format --check` | sin hallazgos |
| Python — tipado | `mypy --strict` | sin hallazgos |
| Contratos | `make contracts` | 6 esquemas, 2 ejemplos, 2 OpenAPI |

**Total: 123 pruebas automatizadas, 0 fallos.**

## 4. Lo que NO cubre la fase 0

Declarado de forma explícita:

- No hay autenticación ni autorización implementadas.
- No hay módulos de negocio (clientes, instrumentos, órdenes, métodos,
  sesiones, certificados).
- No hay ninguna fórmula metrológica de Metrocal: el motor ejecuta
  definiciones genéricas.
- No se emiten certificados.
- Los flujos de integración continua están definidos pero **no se han
  ejecutado en GitHub Actions**.
- Las pruebas de Playwright están configuradas pero **no se han ejecutado**.
- No hay verificación en navegadores móviles reales.
- No hay pruebas de rendimiento ni objetivos de latencia.
- El almacenamiento de objetos local es un doble de pruebas, no un almacén de
  producción.
- No se ha hecho ninguna prueba de penetración.

## 5. Conclusión

La fase 0 permite:

- iniciar el entorno de desarrollo con comandos documentados;
- comprobar la comunicación entre todos los componentes;
- ejecutar las validaciones básicas de los cuatro ecosistemas.

**Se considera completada.** La fase 1 está bloqueada por una dependencia
externa: la entrega de los documentos fuente del método NI-MCIT-B-01.
