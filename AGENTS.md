# AGENTS.md — Instrucciones para agentes de desarrollo

Este es el **documento principal** para cualquier agente de IA o persona que
trabaje en este repositorio. `CLAUDE.md` referencia estas mismas reglas para
evitar divergencias entre herramientas.

Si una instrucción de este archivo entra en conflicto con una sugerencia de un
modelo, **prevalece este archivo**.

---

## 1. Qué estamos construyendo

Una plataforma empresarial de gestión metrológica para Metrocal: calibraciones,
cálculo de incertidumbre, trazabilidad y emisión de certificados.

No es un prototipo ni un CRUD. Es un sistema crítico: un error de cálculo no
detectado se convierte en un certificado incorrecto emitido a un cliente.

**Prioridad de decisiones, en este orden:** exactitud → seguridad →
trazabilidad → mantenibilidad → velocidad de implementación.

---

## 2. Stack tecnológico (fijo)

| Capa | Tecnología |
|------|------------|
| Frontend | React 19, TypeScript estricto, Vite, Tailwind CSS v4, shadcn/ui, TanStack Router/Query/Table, React Hook Form, Zod, React Flow, Monaco, KaTeX, PWA + IndexedDB |
| Backend | Go 1.25, `net/http` + Chi, PostgreSQL 18, pgx, sqlc, Goose, OpenAPI, arquitectura hexagonal, monolito modular |
| Motor | Rust 1.98, Cargo workspace, Serde, thiserror, Axum, Tokio, Tracing, Criterion, Proptest |
| Ingeniería inversa | Python 3.12, uv, OpenPyXL, NumPy, SciPy, NetworkX, Pandas, Pytest |
| Infraestructura | Docker, Docker Compose, Nginx, OpenTelemetry, GitHub Actions, Chromium (PDF) |

**No se sustituye ni se amplía el stack sin autorización explícita.** No
incorporar Kubernetes, Kafka, Redis ni Elasticsearch sin necesidad demostrada
con evidencia.

---

## 3. Reglas que no se negocian

### Metrología y cálculo

1. **No inventar reglas metrológicas.** Si falta información para implementar
   una fórmula, se registra la duda y se solicita aclaración antes de escribir
   código.
2. **No corregir inconsistencias en silencio.** Una discrepancia entre el
   procedimiento documentado y la hoja de cálculo se registra en
   `docs/metrology/DISCREPANCIAS.md`; no se "arregla" por iniciativa propia.
3. **Cero, ausente, no aplicable y error son cuatro cosas distintas.** Nunca se
   sustituye un dato ausente por cero.
4. **No se redondean los resultados intermedios** salvo que la política
   numérica versionada lo declare explícitamente.
5. **Un error matemático es un error**, no un `NaN`, un infinito ni un cero.
6. Toda modificación de una regla matemática exige evidencia, pruebas de
   regresión y aprobación técnica.

### Seguridad

7. **Ningún secreto en el repositorio.** Ni en código, ni en pruebas, ni en
   ejemplos, ni en documentación.
8. **Nunca registrar** contraseñas, tokens, cookies ni datos personales en
   logs o telemetría.
9. **No reducir requisitos de seguridad** para simplificar una tarea.
10. El motor de cálculo **no se expone a Internet**.
11. El DSL **no ejecuta** `eval`, código arbitrario ni comandos del sistema.
12. Quien edita un método **no puede aprobar** sus propios cambios.

### Datos de Metrocal

13. **No versionar** archivos originales de clientes ni libros de Excel de
    producción. Están excluidos en `.gitignore`.
14. **No transferir** archivos confidenciales a servicios externos.
15. **No generar datos reales de clientes** en pruebas ni en ejemplos.

### Proceso

16. **No declarar una tarea completada sin verificarla** ejecutando las
    comprobaciones correspondientes y mostrando la salida real.
17. **No desactivar pruebas** para conseguir una compilación verde.
18. **No ocultar errores.** Un fallo se reporta tal como ocurre.
19. **No hacer commits, push ni despliegues** sin autorización explícita.
20. Cambios pequeños y verificables. Resolver los problemas en su origen.
21. **No implementar los trece métodos a la vez.** El piloto es NI-MCIT-B-01.
22. **No avanzar de fase** con dependencias técnicas o metrológicas abiertas.

---

## 4. Estructura del repositorio

```
metrocal/
├── apps/
│   ├── web/                     Frontend React (Feature First)
│   └── api/                     Backend Go (hexagonal, monolito modular)
├── engine/                      Cargo workspace del motor de cálculo
│   └── crates/
│       ├── calculation-core/        Núcleo: valores, políticas, grafo, evaluador
│       ├── calculation-dsl/         Lexer, parser, AST, validación
│       ├── calculation-functions/   Catálogo de funciones autorizadas
│       ├── calculation-units/       Unidades y conversiones
│       ├── calculation-trace/       Traza auditable
│       └── calculation-service/     Interfaz HTTP interna (Axum)
├── packages/contracts/          JSON Schema, OpenAPI y tipos compartidos
├── tools/reverse-engineering/   Utilidades Python (fuera de producción)
├── tests/{e2e,performance}/     Pruebas transversales
├── infrastructure/              Docker, Nginx, observabilidad
├── docs/                        Documentación y ADR
└── scripts/                     Utilidades del repositorio
```

### Dependencias permitidas entre crates del motor

```
calculation-units ──┐
                    ├──> calculation-core ──> calculation-functions ──┐
calculation-dsl ────┘            │                                    ├──> calculation-service
                                 └──> calculation-trace ──────────────┘
```

`calculation-core` **no puede** depender de Axum, Tokio, PostgreSQL ni de
ningún framework de infraestructura.

### Límites de la arquitectura hexagonal (Go)

- `internal/modules/<m>/domain`: entidades y puertos. No importa `net/http`,
  `chi`, `pgx`, `database/sql` ni `encoding/json`.
- `internal/modules/<m>/app`: casos de uso. Depende de `domain`, nunca de
  adaptadores concretos.
- `internal/modules/<m>/adapter/...`: adaptadores de entrada y salida.
- `internal/platform/...`: infraestructura transversal.
- Los módulos **no se importan entre sí**: se comunican por puertos.

Estas reglas se verifican automáticamente en
`apps/api/internal/architecture/boundaries_test.go`. Si falla esa prueba, el
diseño se corrige; no se relaja la prueba.

---

## 5. Antes de dar una tarea por terminada

Ejecute lo que corresponda y **muestre la salida real**:

```bash
make lint      # linting y formato de todo el repositorio
make test      # pruebas de todo el repositorio
make contracts # JSON Schema, ejemplos y OpenAPI
make up        # entorno local
make smoke     # chain navegador -> API -> PostgreSQL y motor
```

Por componente:

```bash
make web-lint web-test web-build
make engine-lint engine-test
make api-lint api-test
make re-lint re-test
```

Si algo falla, se reporta el fallo. No se "arregla" ocultándolo.

---

## 6. Convenciones de código

- **Idioma — regla única:** el **código va en inglés**; los **comentarios van en
  español**.

  | Elemento | Idioma | Ejemplo |
  |----------|--------|---------|
  | Identificadores: tipos, funciones, variables, campos, módulos | inglés | `fn rounds_to_declared_decimal_places`, `forbiddenInDomain` |
  | Nombres de prueba y descripciones (`it`, `t.Run`, `#[test]`) | inglés | `it('caps the backoff at 10 minutes')` |
  | Nombres de archivo | inglés | `internal_api.rs`, `health.spec.ts` |
  | Comentarios y documentación de código (`///`, `//`, docstrings) | **español** | `/// Devuelve la serie contenida, si la hay.` |
  | Mensajes de error y textos de interfaz | **español** | `"la serie esta vacia"` |
  | Documentación del repositorio (`docs/`, `README`) | **español** | — |

  Los mensajes de error y la interfaz van en español porque son **producto**:
  los lee un metrólogo, no un desarrollador.

  **Esta regla se verifica automáticamente.** `make naming` (incluido en
  `make lint` y en la integración continua) revisa nombres de archivo,
  identificadores y nombres de objetos SQL, y falla si encuentra palabras en
  español. No es una recomendación: es una puerta de calidad.

  **Excepción decidida:** los nombres del catálogo de funciones del DSL
  (`promedio`, `redondear`, `desv_est_muestral`, `convertir`, `es_ausente`)
  van en **español**. No son código: son el vocabulario que un metrólogo
  escribe al configurar un método. Decisión registrada en
  [`docs/adr/0012-vocabulario-del-dsl-en-espanol.md`](docs/adr/0012-vocabulario-del-dsl-en-espanol.md).
  Una función nueva del catálogo se nombra en español; el código que la
  implementa, en inglés.
- **Comentarios:** explican *por qué*, no *qué*. Un comentario que repite el
  código sobra.
- **Errores:** siempre con contexto suficiente para diagnosticar sin depurador.
- **Pruebas:** nombres que describen el comportamiento esperado, no la función
  probada.
- **TypeScript:** modo estricto reforzado (`noUncheckedIndexedAccess`,
  `exactOptionalPropertyTypes`). Prohibido `any`.
- **Rust:** `unsafe` prohibido; `unwrap`, `expect` y `panic!` vetados fuera de
  pruebas.
- **Go:** errores envueltos con `%w`; `context.Context` como primer parámetro.
- **Python:** `mypy --strict` y `ruff` sin excepciones no justificadas.

---

### 6.1 Frontend: cómo se organiza el código

**Feature First.** Cada funcionalidad es autónoma y contiene lo suyo:

```
src/features/<feature>/
├── api/          contratos, tipos y `queryOptions` de TanStack Query
├── hooks/        custom hooks: TODA la lógica vive aquí
└── components/   componentes de presentación
```

Lo compartido entre funcionalidades vive en `src/components/ui`,
`src/components/layout`, `src/hooks` y `src/lib`.

**La lógica no vive en los componentes.** Un componente de ruta compone;
no decide. El patrón es siempre el mismo:

```tsx
// ❌ lógica dentro del componente
function LaboratoryPage() {
  const [values, setValues] = useState({});
  function run() { /* construir entradas, llamar, comparar… */ }
  …
}

// ✅ la lógica en un custom hook; el componente solo dibuja
function LaboratoryPage() {
  const laboratory = useLaboratory(versionId);
  return <InputForm variables={laboratory.inputVariables} … />;
}
```

Reglas concretas que se aplican en este repositorio:

| Regla | Motivo |
|-------|--------|
| Un custom hook por caso de uso (`useVersionEditor`, `useLaboratory`, `useCaptureSession`) | El componente queda legible y la lógica se prueba sin montar nada |
| El estado derivado se calcula **durante el render**, no en un efecto | Un `setState` dentro de un efecto provoca renderizados en cascada |
| Los efectos solo para sincronizar con sistemas externos (KaTeX, Monaco, IndexedDB) | Es para lo único que existen |
| Referencias estables en las dependencias (`EMPTY_VARIABLES` en lugar de `?? []`) | `?? []` crea un array nuevo cada render e invalida toda memoización |
| Las conversiones de dominio viven en `api/` (`engine-values.ts`), no en los componentes | La regla «vacío es ausente, nunca cero» debe estar en un solo sitio |
| Componentes pequeños y de una sola responsabilidad | `MeasurementInput`, `ResultList`, `RunHistory`, `TraceView` |
| El estado remoto es de TanStack Query y no se duplica en `useState` | Dos fuentes de verdad divergen |
| Props tipadas y estrechas; nada de `any` | `exactOptionalPropertyTypes` está activo |

**Rutas.** Nombres de archivo y segmentos de URL en inglés
(`/methods/$code`, `/versions/$id`, `/laboratory/$id`, `/capture/$sessionId`).
El texto visible va en español.

## 7. Fases del proyecto

| Fase | Contenido | Estado |
|------|-----------|--------|
| 0 | Inicialización, arquitectura base, contratos, CI | **Completada** |
| 1 | Ingeniería inversa de NI-MCIT-B-01 | **Parcial**: falta el XLSX original |
| 2 | Núcleo matemático y DSL en Rust | Base implementada en la fase 0 |
| 3 | Validación matemática y equivalencia | Pendiente |
| 4 | Backend empresarial y persistencia | Base implementada en la fase 0 |
| 5 | Frontend administrativo y captura móvil | Base implementada en la fase 0 |
| 6 | Configurador dinámico de métodos | Pendiente |
| 7 | Certificados, auditoría y aprobaciones | Pendiente |
| 8 | Ejecución paralela con el procedimiento original | Pendiente |
| 9 | Validación y aprobación del piloto | Pendiente |
| 10 | Incorporación de los otros doce métodos | Pendiente |

Detalle en `docs/roadmap/ROADMAP.md`.

---

## 8. Documentación obligatoria

Al modificar una funcionalidad hay que actualizar, en el mismo cambio, la
documentación, los contratos y las pruebas afectadas.

| Documento | Ruta |
|-----------|------|
| Arquitectura | `docs/architecture/ARCHITECTURE.md` |
| Dominio | `docs/domain/DOMAIN.md` |
| Requisitos | `docs/REQUIREMENTS.md` |
| Motor de cálculo | `docs/architecture/CALCULATION_ENGINE.md` |
| Precisión numérica | `docs/metrology/NUMERICAL_PRECISION.md` |
| Base de datos | `docs/architecture/DATABASE.md` |
| API | `docs/architecture/API.md` |
| Seguridad | `docs/security/SECURITY.md` |
| Sincronización offline | `docs/architecture/OFFLINE_SYNC.md` |
| Pruebas | `docs/testing/TESTING.md` |
| Despliegue | `docs/DEPLOYMENT.md` |
| Hoja de ruta | `docs/roadmap/ROADMAP.md` |
| Decisiones (ADR) | `docs/adr/` |

Toda decisión arquitectónica relevante se registra como ADR.
