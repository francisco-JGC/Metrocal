# CLAUDE.md

> **Las reglas de este proyecto viven en [`AGENTS.md`](./AGENTS.md).**
> Este archivo existe para que Claude Code cargue el mismo contrato que
> cualquier otro agente. Si los dos documentos divergieran, manda `AGENTS.md`.

Lea `AGENTS.md` completo antes de modificar nada. Lo que sigue es un resumen
operativo, no un sustituto.

## Resumen operativo

**Qué es:** plataforma crítica de gestión metrológica (calibraciones,
incertidumbre, trazabilidad, certificados). No es un CRUD.

**Prioridades:** exactitud → seguridad → trazabilidad → mantenibilidad →
velocidad.

**Stack fijo:** React + TypeScript estricto + Vite + Tailwind + shadcn/ui
(frontend) · Go + Chi + pgx + sqlc + PostgreSQL (backend) · Rust + Axum
(motor de cálculo) · Python + uv (ingeniería inversa). No sustituir ni ampliar
sin autorización.

## Líneas rojas

- No inventar reglas metrológicas. Ante una duda que afecte resultados,
  registrarla y preguntar **antes** de implementar.
- Cero ≠ ausente ≠ no aplicable ≠ error. Nunca sustituir un dato ausente por
  cero.
- No redondear resultados intermedios salvo que la política versionada lo
  declare.
- No corregir discrepancias metrológicas en silencio: registrarlas.
- Ningún secreto en el repositorio. Nunca registrar credenciales ni datos
  personales en logs.
- No versionar ni enviar a terceros archivos confidenciales de Metrocal.
- No desactivar pruebas para que compile. No ocultar errores.
- No declarar una tarea completada sin ejecutar las comprobaciones y mostrar
  la salida real.
- No hacer commits, push ni despliegues sin autorización explícita.

## Convención de idioma

**Código en inglés, comentarios en español.** Identificadores, nombres de
prueba, nombres de archivo y nombres de objetos SQL en inglés. Comentarios,
mensajes de error, textos de interfaz y documentación en español: son
producto, los lee un metrólogo.

Se verifica con `make naming`, incluido en `make lint` y en la integración
continua. **Ejecútelo antes de dar por terminado cualquier cambio.**

**Frontend:** Feature First, la lógica en custom hooks y los componentes solo
renderizan. Detalle en `AGENTS.md` §6.1.

## Comandos de verificación

```bash
make lint        # linting y formato de todo el repositorio
make test        # pruebas de todo el repositorio
make contracts   # JSON Schema, ejemplos y OpenAPI
make up && make smoke   # entorno local y comprobación extremo a extremo
```

## Dónde está cada cosa

| Necesito… | Ruta |
|-----------|------|
| Reglas completas | `AGENTS.md` |
| Arquitectura | `docs/architecture/ARCHITECTURE.md` |
| Motor y DSL | `docs/architecture/CALCULATION_ENGINE.md` |
| Política numérica | `docs/metrology/NUMERICAL_PRECISION.md` |
| Seguridad | `docs/security/SECURITY.md` |
| Sincronización offline | `docs/architecture/OFFLINE_SYNC.md` |
| Decisiones tomadas | `docs/adr/` |
| Estado y siguientes pasos | `docs/roadmap/ROADMAP.md` |

## Al terminar una sesión de trabajo

1. Ejecutar las comprobaciones y pegar la salida real.
2. Actualizar documentación, contratos y pruebas afectadas en el mismo cambio.
3. Registrar como ADR cualquier decisión arquitectónica nueva.
4. Enumerar explícitamente lo que quedó pendiente y por qué.
