# Arquitectura

## 1. Objetivo

Sustituir progresivamente la dependencia de hojas de cálculo por una
plataforma web con un motor matemático propio, configurable, determinista,
reproducible y auditable.

Excel queda como **fuente de evidencia** para la ingeniería inversa. Nunca
como dependencia del motor de producción.

## 2. Componentes

| Componente | Tecnología | Responsabilidad | Expuesto |
|------------|------------|-----------------|----------|
| `web` | React + TypeScript + Vite | Interfaz administrativa y captura móvil (PWA) | Sí, vía gateway |
| `api` | Go + Chi | Lógica empresarial, persistencia, autorización, orquestación | Sí, vía gateway |
| `engine` | Rust + Axum | Compilación y ejecución de métodos, traza | **No** |
| `postgres` | PostgreSQL 18 | Fuente central de información | Solo red interna |
| `storage` | Compatible con S3 | Evidencias y certificados | Solo red interna |
| `gateway` | Nginx | Punto único de entrada, TLS, límites de tasa | Sí |

### Flujo de una calibración (diseño objetivo)

```
Técnico (PWA)
   │ captura mediciones, incluso sin conexión (IndexedDB + cola idempotente)
   ▼
API (Go)
   │ valida permisos, resuelve la versión vigente del método,
   │ reúne constantes, tablas de referencia y datos de patrones
   ▼
Motor (Rust)
   │ compila la definición, construye el grafo, ordena, evalúa
   │ devuelve resultados, intermedios, advertencias y traza
   ▼
API (Go)
   │ persiste CalculationRun + CalculationTrace + versiones
   ▼
Revisión técnica → Aprobación → Certificado (PDF + hash)
```

## 3. Principios

### 3.1 La lógica matemática vive en un solo lugar

El motor es el único componente que evalúa fórmulas. Ni Go ni React replican
cálculos, ni siquiera "para previsualizar". Una previsualización en el editor
de fórmulas se resuelve llamando al motor.

**Motivo:** dos implementaciones de la misma fórmula divergen tarde o
temprano, y la divergencia aparecería como una diferencia inexplicable entre
lo que ve el técnico y lo que dice el certificado.

### 3.2 El motor no conoce la base de datos

El motor recibe en cada solicitud la definición completa del método y todas
las entradas. No consulta PostgreSQL.

**Motivo:** reproducibilidad. Para repetir un cálculo de hace tres años basta
con reenviar la misma solicitud, sin depender del estado actual de la base.

### 3.3 Los métodos son datos, no código

Un método se describe con variables, fórmulas, constantes, tablas y políticas
numéricas versionadas. Añadir un método no requiere compilar nada.

### 3.4 Monolito modular antes que microservicios

Un único despliegue de Go con módulos de límites explícitos. La separación se
verifica con pruebas automáticas
(`apps/api/internal/architecture/boundaries_test.go`), no con buena voluntad.

**Motivo:** el equipo y el volumen de operación no justifican el coste
operativo de los microservicios. La modularidad interna permite extraer un
módulo más adelante si hiciera falta.

El motor sí es un proceso aparte, por tres razones concretas: Rust ofrece
garantías de corrección que Go no, el aislamiento de recursos protege a la API
de un cálculo costoso, y permite versionar el motor de forma independiente del
backend.

## 4. Arquitectura hexagonal en el backend

```
apps/api/internal/
├── modules/<modulo>/
│   ├── domain/            entidades + puertos (interfaces)
│   ├── app/               casos de uso
│   └── adapter/
│       ├── httpadapter/   adaptador de entrada
│       └── postgres/      adaptador de salida
└── platform/              infraestructura transversal
    ├── config/  httpx/  logging/  postgres/  engine/  server/
```

Reglas verificadas automáticamente:

| Regla | Verificación |
|-------|--------------|
| `domain` no importa `net/http`, `chi`, `pgx`, `database/sql`, `encoding/json` | `TestElDominioNoDependeDeInfraestructura` |
| `app` no importa transporte ni persistencia concreta | `TestLaCapaDeAplicacionNoDependeDeInfraestructura` |
| Los módulos no se importan entre sí | `TestLosModulosNoSeImportanEntreSi` |
| `platform` no depende de casos de uso de negocio | `TestLaPlataformaNoDependeDeLosModulosDeNegocio` |

`platform/server` es la única excepción: es el ensamblador que inyecta las
dependencias de cada módulo.

## 5. Estructura del motor

```
calculation-units ──┐
                    ├──> calculation-core ──> calculation-functions ──┐
calculation-dsl ────┘            │                                    ├──> calculation-service
                                 └──> calculation-trace ──────────────┘
```

| Crate | Responsabilidad |
|-------|-----------------|
| `calculation-units` | Catálogo de unidades y conversiones afines |
| `calculation-dsl` | Lexer, parser, AST, validación de identificadores |
| `calculation-core` | Valores, políticas numéricas, grafo, orden topológico, evaluador |
| `calculation-functions` | Catálogo versionado de funciones autorizadas |
| `calculation-trace` | Documento de traza auditable |
| `calculation-service` | Interfaz HTTP interna (Axum), autenticación, límites |

`calculation-core` no depende de Axum, Tokio ni de ninguna base de datos. La
inversión de dependencias se hace con dos rasgos: `FunctionRegistry` (quién
puede ejecutarse) y `ExecutionObserver` (quién registra la traza).

## 6. Frontend: Feature First

```
apps/web/src/
├── app/           composición: router y cliente de consultas
├── routes/        rutas basadas en archivos (TanStack Router)
├── features/<f>/  api/ · components/ · hooks/  por funcionalidad
├── components/    ui/ (shadcn) y layout/ compartidos
├── hooks/  lib/  offline/  i18n/  styles/
```

- **Estado remoto:** TanStack Query, única fuente. No se duplica en stores.
- **Estado local de interfaz:** `useState`/`useReducer` en el componente.
- **Estado offline:** IndexedDB con cola de operaciones idempotente.
- **División de código:** automática por ruta; Monaco y React Flow en *chunks*
  separados para no cargarlos en el arranque.

## 7. Contratos

| Contrato | Formato | Ubicación |
|----------|---------|-----------|
| API pública | OpenAPI 3.1 | `packages/contracts/openapi/metrocal-api.yaml` |
| Interfaz interna del motor | OpenAPI 3.1 | `packages/contracts/openapi/engine-internal.yaml` |
| Mensajes del motor | JSON Schema 2020-12 | `packages/contracts/schemas/` |
| Tipos del frontend | TypeScript | `packages/contracts/src/index.ts` |

`make contracts` valida los esquemas, los ejemplos y los documentos OpenAPI.
Un contrato que no valida detiene la integración continua.

## 8. Decisiones registradas

Las decisiones con alternativas descartadas están en [`../adr/`](../adr/).
