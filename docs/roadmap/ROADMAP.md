# Hoja de ruta

Regla general: **no se avanza automáticamente entre fases** cuando quedan
dependencias técnicas o metrológicas sin resolver.

---

## Fase 0 — Inicialización · **COMPLETADA**

Monorepositorio, arquitectura base, contratos, seguridad inicial, control de
calidad y entorno local verificado extremo a extremo.

Entregado:

- Monorepositorio con frontend, backend, motor, contratos, herramientas de
  ingeniería inversa, infraestructura y documentación.
- Motor de cálculo con DSL funcional: lexer, parser, AST, validación
  semántica, grafo de dependencias, detección de ciclos, orden topológico
  determinista, evaluador, políticas numéricas, catálogo de funciones,
  unidades y traza auditable.
- Backend Go hexagonal con límites verificados por pruebas automáticas.
- Frontend React PWA con cola offline idempotente.
- PostgreSQL con migraciones y bitácora de auditoría append-only.
- Contratos JSON Schema y OpenAPI validados en integración continua.
- 123 pruebas automatizadas y comprobación de humo de 10 puntos.

Criterios de aceptación: ver [`FASE_0_ACEPTACION.md`](FASE_0_ACEPTACION.md).

---

## Fase 1 — Ingeniería inversa de NI-MCIT-B-01 · **PARCIAL (avanzada)**

Ejecutada el 22 de diciembre de 2026 sobre el inventario OOXML entregado.
**No puede declararse completada**: falta el archivo Excel original.

### Entregado

- Herramientas reutilizables en `tools/reverse-engineering`: tokenizador y
  analizador sintáctico reales de fórmulas de Excel, AST serializable,
  traslación de referencias, resolución de referencias estructuradas, grafo de
  dependencias, normalización de algoritmos, clasificación semántica y
  generación de artefactos. **87 pruebas**, ruff y `mypy --strict` limpios.
- **9 264 fórmulas** inventariadas y expandidas, coincidiendo exactamente con
  lo declarado por la extracción previa.
- **9 264 analizadas a AST** (100 %), ninguna sin resolver.
- Grafo de **12 020 nodos** sin ciclos, con orden topológico.
- **209 algoritmos** distintos; 22 cubren el 80 % de las celdas.
- **32 funciones** de Excel catalogadas; 9 ya cubiertas por el motor.
- Las **5 variantes** de certificado documentadas, coincidiendo con la
  especificación de Metrocal.
- 17 artefactos en `tools/reverse-engineering/outputs/NI-MCIT-B-01/` y 14
  documentos en `docs/metrology/NI-MCIT-B-01/`. **Ninguno se versiona**: son
  confidenciales.

### Bloqueos

El **XLSX original fue entregado** (SHA-256 verificado) y desbloqueó: 3 445
valores literales, las 9 tablas con su hoja, el grafo con **0 referencias sin
resolver**, y una tubería ejecutable rellenar → recalcular → leer resultados.

| Bloqueo restante | Consecuencia |
|---------|--------------|
| **Sin calibraciones históricas aprobadas** | No hay casos dorados |
| **Sin entorno de Excel de referencia** | LibreOffice no demuestra equivalencia |
| **26 preguntas metrológicas abiertas** | 2 bloquean la fase, 15 bloquean el motor |

### Punto exacto desde el que continuar

1. Resolver **P-02** (calibraciones históricas aprobadas y anonimizadas) y
   **P-03** (entorno de Excel de referencia autorizado).
2. Construir los casos dorados con la tubería ya operativa y comparar contra
   Excel, no contra LibreOffice.
3. Responder las 15 preguntas de prioridad **A** antes de tocar el motor.
4. Validar D-0009 (código de higrotermómetro inválido publica `#N/A`) y
   D-0010 (la primera fila de resultados es de unidades).

## Fase 2 — MVP funcional · **PARCIAL (vertical completa)**

Ejecutada el 23 de diciembre de 2026. El flujo vertical
`React → Go → Rust → PostgreSQL → React` **funciona de extremo a extremo** con
cálculo real, traza auditable y PDF preliminar.

### Entregado y verificado

| Etapa | Estado |
|-------|--------|
| 1 · Motor Rust | ✅ 28 funciones + 2 formas perezosas (`si`, `si_error`), tablas de referencia como tipo propio, estado provisional |
| 2 · Persistencia | ✅ 10 tablas, sqlc, 7 garantías verificadas en la base |
| 3 · Importación de NI-MCIT-B-01 | ⚠️ parcial: traductor Excel→DSL operativo; 8 de 300 fórmulas del alcance traducidas |
| 4 · Panel de métodos y fórmulas | ✅ editor Monaco con autocompletado, KaTeX y fórmula original |
| 5 · Constructor de formularios | ❌ el modelo y la API existen; falta la interfaz de configuración |
| 6 · Captura responsive | ✅ formulario generado desde la configuración, guardado automático |
| 7 · Integración Go ↔ Rust | ✅ real, sin simulación |
| 8 · Laboratorio y recálculo | ✅ ejecutar, comparar ejecuciones, histórico inmutable |
| 9 · Resultados y auditoría | ✅ traza con sustitución de valores, dependencias y versiones |
| 10 · Certificado y PDF | ⚠️ un perfil, PDF real con Chromium, hash registrado; falta el configurador de bloques |

### Lo que NO se hizo

- **Autenticación y roles.** No hay sesiones ni RBAC: cualquiera que alcance la
  API puede configurar. Es el bloqueo principal antes de usarlo con datos
  reales.
- **Constructor visual de formularios** y **visualización React Flow** del grafo.
- **Configurador de bloques del certificado**; los cinco perfiles no están
  parametrizados.
- **Sincronización offline**: la arquitectura está preparada, no implementada.

### Punto exacto desde el que continuar

1. Autenticación, roles y permisos en el backend (bloquea cualquier uso real).
2. Mapear tablas de referencia y construcciones repetibles, que es lo que
   desbloquea el 97 % de las fórmulas que hoy no se traducen.
3. Constructor de formularios y React Flow.
4. Perfiles de certificado parametrizados.

## Fase 2B — Procesamiento metrológico real · **PARCIAL (cadena F-M ejecutando)**

Ejecutada el 23 de diciembre de 2026. La cadena de incertidumbre de
NI-MCIT-B-01 **calcula de extremo a extremo** en la plataforma: bloques
repetibles → presupuesto de incertidumbre → grados de libertad efectivos →
factor de cobertura (tabla k real) → incertidumbre expandida → CMC.

### Entregado y verificado

- **Motor**: bloques repetibles (`BlockDef`, ejecución vectorizada por
  columna con contexto de fila), funciones `columna`, `excluir`, `elemento`,
  modos de búsqueda `exacta/ascendente/descendente`, y corrección del grafo:
  una dependencia repetida ya no fabrica un ciclo inexistente. 93 pruebas.
- **Traductor v2** (contextos de fila, tablas estructuradas, rangos ligados,
  rangos estáticos materializados, nombres definidos): **85,4 % traducida**
  (7 907 / 9 264; antes 14,2 %). Calibración 81,6 %, BD Patron 100 %.
- **Identidad de variables por bloque** (`(versión, bloque, clave)`,
  migración 00005, ADR 0013): columnas homónimas de bloques distintos
  conviven como en la hoja original.
- **Importador de la cadena** (`metrocal-re import-chain` + `scripts/load-chain.py`):
  3 bloques, 62 variables (24 fórmulas de cadena, 0 bloqueadas), 27 tablas
  materializadas (incluida la tabla k de E69:Y70 con su fila de etiquetas
  descartada y anotada), todo `pending_approval`.
- **Ejecución extremo a extremo** con datos sintéticos: 61 celdas-fórmula del
  original ejecutadas; 7 resultados finales contrastados a mano (u_rep,
  u_ecc, u combinada, neff, k en ambas ramas, U expandida, CMC).
- **Frontend**: captura de series (`number_array` y columnas de bloque, claves
  calificadas `bloque__columna`), tipos `Block`/`block_name`. 14 pruebas.
- La validación del motor ya no se oculta tras un 500: el rechazo del motor
  es el resultado de la validación.
- Métricas de 5 niveles en `outputs/NI-MCIT-B-01/metrics/final-fase2b.json`
  (confidencial, no versionado).

### Primera dependencia pendiente por resultado final

| Resultado | Primera dependencia que falta |
|-----------|-------------------------------|
| u_rep, u_ecc, u combinada, neff, k, U expandida | **sigma_c1/sigma_D1/sigma_b1/sigma_conv1**: salen de la composición de masas (BD Patron + densidad del aire), subproceso aún no importado; hoy son entradas manuales provisionales |
| masa convencional por punto (linealidad C23:C33) | fórmula con `CHOOSE` por punto, sin modelar; hoy la columna se captura |
| masa del punto de excentricidad (C50) | ídem (`CHOOSE`) |
| CMC fila completa | solo M16 importada; J16 es entrada manual |
| Certificado con estos resultados | plantillas de presentación (subproceso N-O) sin conectar a la cadena |

### Lo que NO se hizo

- Composición de masas, densidad del aire y convección (subprocesos C-E):
  sus σ entran a mano, marcadas provisionales.
- Paneles de edición de bloques y captura por filas en la web (§12-13 de la
  especificación): el soporte es a nivel de tipos y conversión de valores.
- Validación contra recalculación del libro original con los mismos datos
  (fase 3): lo contrastado a mano son 7 resultados finales.
- LOOKUP (50), SUBTOTAL (10) y los VLOOKUP sobre rangos con fórmulas (570)
  siguen bloqueados en traducción, con motivo registrado.

## Fase 2C — Procesamiento integral del método piloto · **PARCIAL (método integral ejecutando)**

Ejecutada el 23 de diciembre de 2026. NI-MCIT-B-01 ejecuta **integralmente**
desde entradas legítimas: ya no existe ninguna entrada manual artificial.

### Entregado y verificado

- **Composición de masas por punto** (§3): 10 bloques `comp_punto_n` (hasta 50
  masas por punto, dinámicas), catálogo real de patrones (`tblBD_PatronMasa`,
  96 filas × 19 columnas con valores cacheados anotados), `VLOOKUP` exactos,
  convección por `INDEX/MATCH` descendente sobre `deltaMconv`. `punto_n` y
  `sigma_*` son **sumas calculadas**, no entradas.
- **Condiciones ambientales y aire** (§4): promedios de T/HR/P, densidad del
  aire (fórmula CIPM simplificada del original), incertidumbres rectangulares
  y u(ρa); bloque `empuje` por patrón conectado al presupuesto.
- **Funciones** (§5): `elegir` (CHOOSE), `buscar_serie` (búsquedas sobre
  tablas derivadas/bloques calculados), `coincidir` con modo descendente,
  `fila_actual` en contexto de fila, agregaciones con semántica de rango de
  Excel (texto ignorado), igualdad `ausente == ""` (prueba de vacío; nunca
  igual a cero), orden total entre tipos de Excel, MAX_DEPTH 128. LOOKUP(2,1/…)
  y ROW() no se portan: eran el DISTINCT de Excel, sustituido por el modelo.
- **Puntos de calibración** (§6): cantidad dinámica (0-10) sin duplicar
  fórmulas (importador parametrizado); ejecuciones con 1, 3 y 10 puntos.
- **Cadena completa + CMC** (§7): presupuesto por punto (columnas H..Q),
  ν_eff, k, U expandida por fila, CMC escalonada **y curva polinómica** con
  coeficientes reales. 428 variables, 14 bloques, 28 tablas, **0 bloqueos**.
- **Autenticación y roles** (§13): admin/metrologo/tecnico/auditor, bcrypt,
  sesión HMAC en cookie HttpOnly, política por rol verificada con pruebas y
  contra la API real (401/403/200). Bootstrap sin credenciales en el repo.
- **Web** (§8-10): inicio de sesión con guardia global, variables agrupadas
  por bloque con identidad (bloque, clave), captura de calibración dirigida
  por la definición (tablas por bloque con filas dinámicas o cuadrícula fija,
  columnas calculadas no editables, autoguardado local, móvil primero),
  resultados por punto.
- **Certificado** (§11): tabla de resultados por punto desde la ejecución
  persistida; BORRADOR obligatorio (y forzado por CHECK en base); PDF real
  (242 KB) con SHA-256 registrado.
- Motor: 100 pruebas; Go: módulo auth con pruebas de política y de ficha.
- Métricas en `outputs/NI-MCIT-B-01/metrics/final-fase2c.json`: ejecutable y
  ejecutada 61 → **3 798 celdas-fórmula (41,0 %)**; 7-11 ms por ejecución,
  motor en 7,8 MiB.

### Discrepancias del original registradas (requieren decisión metrológica)

1. `X23:X30` multiplican la u combinada del punto n por el k de la fila
   anterior; `X21/X22/X31` usan la propia. Implementado fielmente.
2. La rama alternativa de u(δmB) difiere entre puntos 1-3 (rota: error → "")
   y 4-10 (`VLOOKUP(...)*1000`). Implementado punto a punto tal cual.
3. Coeficientes vacíos de la curva CMC participan como 0 (semántica Excel).

### Lo que NO se hizo

- Comparación contra el libro recalculado con los mismos datos (fase 3).
- Editor visual de bloques/algoritmos más allá de la edición de fórmulas por
  variable (el panel agrupa por bloque y edita fórmulas; §8 completo exigiría
  un diseñador de bloques dedicado).
- Diseñador de formularios conectado a secciones persistidas (§9): la captura
  se genera desde la definición, no desde un diseñador manual.
- Vincular el actor autenticado a la bitácora de auditoría de datos.
- Pulido móvil (gestos, pasos guiados); la captura es responsive y usable.

## Fase 2D — Plataforma de configuración autónoma · **PARCIAL (configuración web operativa)**

Ejecutada el 23 de diciembre de 2026. Un metrólogo configura métodos desde la
web —bloques, variables, fórmulas, formularios y certificados— sin tocar
código, con auditoría de identidad real en cada operación.

### Entregado y verificado

- **Diseñador visual** (§1): grafo React Flow con las dependencias REALES del
  motor (mismo criterio de mención que el backend), foco por vecindario,
  creación/borrado de bloques (el borrado valida dependientes externos),
  creación de variables/columnas, impacto por variable. Persistido por Go+PG,
  ejecutado por Rust.
- **Editor matemático** (§2): a lo existente (Monaco con autocompletado,
  catálogo, KaTeX) se añadió el probador con datos de ejemplo: evalúa la
  fórmula en el contexto REAL de una ejecución histórica elegida (endpoint
  `POST /versions/{id}/preview`, nada se persiste) y compara el resultado de
  la fórmula editada con la guardada.
- **Formularios persistentes** (§3): diseñador de secciones y campos
  vinculados a variables; tablas repetibles vinculadas a bloques (generación
  automática desde las columnas); reordenar, obligatorios, calculados de solo
  lectura; previsualización escritorio/móvil; la captura renderiza la
  configuración guardada y conserva el camino por definición como respaldo.
- **Certificados** (§4): perfiles por bloques persistidos y versionados
  (migración 00007), renderizador que los interpreta sobre la ejecución
  persistida, decimales de presentación (el valor persistido no se toca),
  visibilidad condicional, vista previa HTML/PDF. Primer perfil **+ONA_kg**
  creado respetando la regla documentada de origen X21 (los otros cuatro usan
  X22); marca de BORRADOR impuesta por el renderizador, no configurable.
- **Auditoría por usuario** (§5): bitácora append-only encadenada por hash,
  identidad SIEMPRE desde la sesión verificada (`platform/identity`), eventos
  con versión anterior/nueva para métodos, versiones, variables, fórmulas,
  bloques, tablas, formularios, certificados, mediciones y ejecuciones; si la
  auditoría falla, la operación falla. Vista web con filtros.
- **Método sintético** (§9): `DEMO-TERMO-01` creado solo con las operaciones
  del configurador web: bloque, fórmulas por fila, agregaciones, búsqueda en
  tabla propia, dictamen condicional, formulario de dos secciones y
  certificado propio con decimales. Ejecuta en Rust: CONFORME.
- **Correspondencia de cobertura** (§7): mapa completo de las 9 264 fórmulas
  en `metrics/coverage-map-fase2d.json` — 3 798 ejecutables/ejecutadas, 3 210
  trazabilidad desnormalizada (la resuelve el modelo), 996 presentación, 768
  catálogo como datos, 200 auxiliares DISTINCT, 66 rama lb/kg de perfiles,
  215 pendientes de clasificar. Alcance de los «0 bloqueos» aclarado.
- **Preparación de validación con Excel** (§8): `GET /runs/{id}/export`
  (entradas, intermedios, finales, coordenadas originales, unidades,
  versiones) y **10 casos exportados** en `validation-cases/` cubriendo
  puntos (1/3/10), unidades (g/kg), composición múltiple, ambiente, ramas de
  k (2 y 2.87), convección y límites de CMC. Sin afirmación de equivalencia.

### Lo que NO se hizo

- Recalcular el libro original con estos casos y comparar (fase 3).
- Los perfiles ONA 2-5 y los decimales dinámicos en función de `decim`.
- Campos administrativos del certificado (cliente, número) — esperan el
  modelo de datos administrativo.
- Arrastrar y soltar en los diseñadores (se reordena con botones).
- Pruebas E2E automatizadas de interfaz (la verificación E2E fue por API).

## Fase 3 — Validación matemática, funcional y cierre del piloto · **PARCIAL (evidencia completa; validación metrológica pendiente)**

Ejecutada el 23 de diciembre de 2026. Informes en `docs/validation/`.

- **Equivalencia contra Microsoft Excel real** (16.108.3, automatizado sobre
  copias con hash verificado): **13 de 14 casos del golden master con cero
  diferencias** a 15 cifras significativas (límite de extracción de Excel);
  el caso de 10 puntos diverge solo por un **defecto del libro original**
  (su DISTINCT pierde el código del punto 8 → empuje omitido), documentado
  como discrepancia nº 4 sin corregirse en silencio.
- **Golden master**: 14 casos con identificador, hash de fuente, entradas,
  esperado/obtenido, coordenadas, unidades, versiones y evidencia de
  recálculo; motor de comparación con primera operación divergente.
- **Certificados**: los 5 perfiles del original como configuración versionada
  (decimales dinámicos `decim`, segunda tabla lb/kg importada de T36:Y46,
  regla X21 de +ONA_kg); texto obligatorio corregido al literal exigido;
  **PDF generado en servidor y descargado desde el navegador** con hash
  verificado (sin scripts).
- **E2E Playwright**: 15/15 — 5 escenarios (metrólogo, técnico, auditor,
  certificados, método genérico) × Chromium escritorio/móvil y WebKit.
- **Seguridad**: mutación+auditoría **atómicas** (transacción por contexto);
  cadena de hashes serializada con `pg_advisory_xact_lock` (12 escrituras
  concurrentes, 0 bifurcaciones); revisión completa con 4 hallazgos abiertos.
- **Rendimiento**: motor p50 18 ms / API p50 67 ms / PDF p50 360 ms;
  10 concurrentes sin errores; memoria por servicio documentada.
- **Cobertura**: las 215 fórmulas pendientes clasificadas (solo `decim` y la
  segunda tabla eran necesarias; importadas). UnidadPatron es derivada
  (=UnidadEscala) en el original: anotado.

**Estado declarado:** preparado para demostración y para revisión
metrológica (con salvedades). **NO validado metrológicamente, NO autorizado
para producción** — requieren aprobación expresa de Metrocal
(`PILOT_READINESS.md`).

## Fase 4 — Estabilización y preparación de demostración · **COMPLETADA (demostrable; aprobación de Metrocal pendiente)**

Ejecutada el 23 de diciembre de 2026.

- **Seguridad**: revocación efectiva de sesiones (tabla + verificación en
  Identify + prueba de regresión); Monaco **auto-alojado** (eliminada la
  dependencia del CDN en tiempo de ejecución; −9 MB al excluir servicios
  TS/JSON/CSS) con DOMPurify 3.5.2 forzado por alias de Vite; vitest/katex
  actualizados; cadena de auditoría **canónica y verificable** por endpoint;
  el humo ya no inserta eventos. `SECURITY_REMEDIATION.md`.
- **Certificados**: campos administrativos reales (cliente, dirección, número
  provisional, detalles del instrumento) desde la sesión de calibración;
  tarjeta de identificación en la captura; paginación (break-inside) en los
  documentos.
- **Demostración**: sembrador idempotente (`demo-seed.py`, contraseña por
  entorno), recorrido de 16 pasos verificado en navegador real
  (`demo-journey.spec.ts`, 43 s) y `DEMO_GUIDE.md`.
- **UX**: portada rehecha como panel por rol (la anterior aún decía «fase 0»);
  revisión por capturas del resto de pantallas.
- **Verificación total**: lint/test/contratos/humo en verde; Playwright
  18/18; regresión matemática contra Excel 0 diferencias; respaldo y
  restauración verificados; reinicio de servicios sin pérdida.
- Las 4 discrepancias del libro, con impacto cuantificado y casos
  reproducibles, empaquetadas para decisión en `METROLOGICAL_REVIEW_GUIDE.md`.

**Pendiente antes de producción**: aprobación metrológica de Metrocal (4
discrepancias + criterios de aceptación), pruebas en dispositivos físicos,
toolchain Go 1.26, glob/minimatch de herramientas, anclaje externo de la
cadena de auditoría.

## Fase 4 — Backend empresarial y persistencia · **BASE IMPLEMENTADA**

Pendiente: módulos de identidad, clientes, instrumentos, patrones, órdenes de
trabajo, métodos, sesiones y mediciones, con su esquema, consultas sqlc,
casos de uso, autorización y contrato OpenAPI.

---

## Revisión del dominio y simplificación funcional · **COMPLETADA**

Ejecutada el 23 de diciembre de 2026, a petición expresa: parar funcionalidades
y hacer comprensible el flujo metrológico completo. Entregables en
`docs/domain/` y confidenciales en `docs/metrology/NI-MCIT-B-01/` y
`outputs/NI-MCIT-B-01/`.

- **Mapa funcional** (`FUNCTIONAL_MAP.md`): el flujo de la toma de datos al
  certificado desde la perspectiva del usuario, con quién aporta cada dato.
- **Catálogo semántico** (`semantics.py`, fuente única): las 495 variables con
  nombre en español, descripción metrológica, unidad, subproceso, fórmula,
  dependencias y referencia de Excel. **0 significados inventados; 13
  marcados «pendiente de confirmar»** (familia del divisor √48 y 2
  intermedias del empuje). Alimenta la configuración (API), el módulo TS de
  la web y los documentos.
- **Ejemplo completo explicado** (`WORKED_EXAMPLE.md`, confidencial): el caso
  1 del golden master paso a paso con fórmulas semánticas, valores reales,
  sustituciones y unidades.
- **Matriz de trazabilidad** (`TRACEABILITY_MATRIX.md`): del campo del
  formulario al campo del certificado, por cada dato publicado.
- **Técnico**: calibración **paso a paso** (7 etapas con ayuda contextual,
  nombres metrológicos, sin identificadores internos ni DSL; traza plegada
  como «avanzado»).
- **Metrólogo**: vista **Subprocesos** (12 grupos comprensibles; por variable:
  ecuación KaTeX, dependencias con nombre, ejemplo de la última ejecución,
  evidencia de procedencia; el editor del DSL queda como herramienta
  avanzada).
- **Complejidad innecesaria** identificada y en parte eliminada
  (`UX_SIMPLIFICATION.md`).
- **Motor intacto**: ni una fórmula tocada; regresión del golden master tras
  la revisión: **392 coincidencias, 0 diferencias reales**.

## Autoría sin fórmulas y plantillas de subproceso · **COMPLETADA**

Ejecutada el 23 de diciembre de 2026, como continuación acordada de la
revisión del dominio: que un usuario sin conocimiento del DSL pueda editar y
componer métodos. Diseño en `docs/domain/METHOD_AUTHORING.md` y ADR 0014.

- **Datos del método** (`/tables/:versión`): editor de tablas de referencia
  como rejilla (celdas, filas, tablas nuevas), con etiquetas semánticas de
  columnas (`TABLE_COLUMNS` en `semantics.py`, única fuente), la regla dura
  celda vacía = ausente ≠ 0, versión de los datos explícita y **avisos de
  consistencia** para las columnas que el libro original declara calculadas
  (nunca autocorrección).
- **Parámetros del método** (`/parameters/:versión`): las 23 constantes
  (coeficientes CMC incluidos) editables como datos por subproceso, sin
  exponer fórmulas; el upsert conserva fórmula y procedencia.
- **Plantillas de subproceso** (ADR 0014): solo nacen por **extracción** de
  una versión existente (jamás redactadas por la plataforma). Extraer desde la
  vista Subprocesos; biblioteca en `/templates`; aplicar en una versión
  borrador («Añadir desde plantilla»). El servidor calcula el cierre de
  dependencias (las externas quedan declaradas como entradas), rechaza los
  choques de nombre y deja TODO lo insertado `pending_approval`.
  Backend: migración `00011_subprocess_templates.sql`, `POST/GET
  /v1/templates`, `POST /v1/versions/{id}/apply-template`; auditoría
  `template.extract` / `template.apply` con identidad de sesión.
- **Generador persistente** `export_semantics.py` para `semantics.gen.ts`
  (antes se volcaba a mano).
- **E2E escenario 6** (`scenario-6-authoring.spec.ts`): parámetros → tabla
  nueva con persistencia → extracción → biblioteca → aplicación a un método
  nuevo → validación en el motor. En verde.
- **Regresión del golden master tras todo lo anterior: 392 coincidencias
  numéricas, 0 diferencias reales** (caso 1 contra el Excel recalculado).

Deuda anotada: el OpenAPI público (`packages/contracts/openapi/metrocal-api.yaml`)
sigue en fase 0 (solo salud) — documenta la deuda de TODOS los módulos de
negocio, no solo de este.

## Certificado con el formato real y asistente de captura · **COMPLETADA**

Iniciada el 23 de diciembre de 2026 con el proyecto de producción de Metrocal
como referencia (confidencial, `references/grupometrocal`; análisis en
`references/analisis/BRECHAS-B01.md`). El Excel de ese sistema es byte a byte
nuestro libro original, así que el motor ya estaba validado contra lo mismo
que usa producción.

Completado (B14–B25 del análisis de brechas):
- **Variables ambientales del certificado** importadas del libro
  (General!I4/I5/I9/I14/I19 + catálogo de termohigrómetros
  `rng_bd_patron_c6_l10` de BD Patron!C6:L10): el ± impreso junto a T y HR es
  la exactitud de certificado del equipo ambiental. 500 variables, 29 tablas,
  0 bloqueadas; regresión del golden master intacta (392/0).
- **Renderizador con la estructura del certificado emitido**: identificación
  de 15 pares, tabla de resultados de 6 columnas (repetibilidad y
  excentricidad en celda única, regla «No aplica» del original), segunda
  tabla por unidad, condiciones ambientales «( x ± y )», textos literales de
  método e incertidumbre (GUM k=2), tabla «Descripción de patrones
  utilizados» resuelta contra los catálogos (un código ausente se marca,
  jamás se omite), observaciones con las 4 cláusulas fijas.
- **Regla CMC** (presentación): la U impresa es max(U calculada, CMC del
  punto) — regla del sistema en producción, declarada en el propio borrador
  como pendiente de ratificación por Metrocal; el valor calculado íntegro
  queda en la traza.
- **Formato numérico SI**: coma decimal, espacio fino de millares, decimales
  de la resolución d, U en cifras significativas (pruebas unitarias en
  `certificate/format_test.go`).
- **Servicio PDF por CDP** (`Page.printToPDF`): carta 8.5×11 in, márgenes
  reales, cabecera y pie repetidos por página con paginación «Pág. N de M».
  El banner de BORRADOR ocupa el lugar del membrete y se repite en todas las
  páginas; la emisión oficial, numeración, firma y sello siguen siendo de
  Metrocal.
- Perfiles recargables con `scripts/load-certificate-profiles.py`.

### Asistente y ciclo de vida (B1–B13) · completado el mismo día

- **Orden físico del laboratorio** en el asistente: Identificación → Ambiente →
  **Excentricidad → Repetibilidad → Puntos de calibración** → Resultados; la
  composición de masas de cada punto vive plegada dentro de «Puntos de
  calibración», con **selección por código del catálogo** (datalist con aviso
  «código fuera del catálogo», jamás omisión silenciosa). El equipo ambiental
  también se elige del catálogo de termohigrómetros.
- **Identificación de primera clase**: campos del instrumento y del servicio
  (objeto, marca, modelo, serie, rango, lugar, fechas, código de servicio)
  que viajan con su etiqueta al bloque de identificación del certificado.
  Validaciones no bloqueantes: rango mín<máx y fechas AAAA-MM-DD.
- **Posiciones de excentricidad etiquetadas** (Centro, Frente, Atrás,
  Izquierda, Derecha).
- **Hoja de anotación de campo imprimible** (`/annotation/:versión`): el
  formulario en blanco con las mismas pruebas y orden del asistente.
- **Revisión del metrólogo** (migración 00012): `POST /v1/sessions/{id}/review`
  sella la sesión (identidad de la SESIÓN autenticada, nunca del cuerpo) y
  asigna número de la **serie anual transaccional** `NI-MC-B-####-AAAA`
  (verificado: 0001 → 0002, idempotente, 403 al técnico — segregación de
  funciones probada en `user_test.go`). El documento sigue siendo BORRADOR.
- E2E actualizados al orden nuevo; demo-journey cubre revisión y número.

Pendiente de la fase: B13 (envío por correo al cliente — requiere
autorización expresa) y B26 (QR de verificación).

## Reorganización por proceso de negocio · **COMPLETADA**

Ejecutada el 23 de diciembre de 2026 tras analizar el frontend y la app móvil
reales de Metrocal (confidenciales, `references/`; análisis en
`references/analisis/FRONTEND-ADMIN.md` y `APP-MOVIL.md`). Crítica aceptada:
la web estaba organizada alrededor del motor genérico; nadie que no lo
construyera podía entenderla. El motor pasa a ser infraestructura invisible —
como el Excel del sistema real, pero auditable.

- **Navegación nueva**: Inicio · **Calibraciones** · **Certificados** ·
  Auditoría · **Configuración**. «Métodos», plantillas y estado del sistema
  desaparecen del menú y viven en Configuración (el equivalente de su
  «Motores de excel»).
- **Calibraciones** (`/calibrations`): empezar una calibración por método
  (asistente + hoja de campo) y la lista de sesiones reales con su estado en
  español (borrador → capturada → calculada → revisada).
- **Certificados** (`/certificates`): las calibraciones procesadas con
  previsualización HTML, PDF por formato y **aprobación de revisión** del
  metrólogo (número de serie incluido). `GET /v1/sessions/{id}/runs` nuevo.
- **Asistente**: lecturas ambientales FINALES bloqueadas hasta terminar las
  mediciones (la regla de la app de campo real: el orden de la norma impuesto
  con readOnly, sin mensajes).
- Portada reescrita a las cuatro entradas del proceso.
- Verificación: 21/21 Playwright en 3 navegadores (la suite completa pasó de
  ~12 min a ~1 min tras corregir el límite de tasa del gateway, que
  estrangulaba la verificación de sesión), `make lint` 0, motor intacto.

## Avanzar = guardar (captura con cola offline) · **COMPLETADA**

Ejecutada el 23 de diciembre de 2026, replicando el principio de la app de
campo real: cada avance de etapa guarda en el servidor.

- Con la referencia rellena, el asistente crea UNA sesión (reutilizada, ya no
  una por ejecución) y cada cambio de etapa deja las entradas en la **cola
  idempotente de la fase 0** (`src/offline/outbox.ts`), que por fin quedó
  cableada: `enqueueLatest` (gana la última escritura, incluso con la
  operación en vuelo — carrera corregida y cubierta por prueba unitaria) y
  un drenador (`src/offline/sync.ts`) que corre siempre (banner de
  conectividad muestra lo pendiente). Sin conexión, la captura espera en la
  cola y se sincroniza sola.
- **Continuar**: desde Calibraciones, una sesión en curso se reabre en el
  asistente hidratada DESDE EL SERVIDOR (`?session=`), aunque el dispositivo
  haya perdido el borrador local. Cubierto en E2E (se borra localStorage y se
  continúa).
- Nota honesta: el servidor devuelve números (200), no el texto tecleado
  (200.00); los decimales de presentación los pone la regla de la resolución.
- Pendiente consciente: crear la sesión exige conexión (el id lo genera el
  servidor); sin red la captura sigue local y sube después.

## Captura 1:1 con la app de campo · **COMPLETADA**

Ejecutada el 23 de diciembre de 2026 con el inventario campo a campo de la app
Android real (`references/analisis/APP-MOVIL.md`) y la copia de la base de
producción (confidencial, `references/`; restaurable con
`docker start metrocal-refdb`).

- **Identificación** en dos grupos y con las etiquetas exactas de la app:
  «Datos del certificado» (Empresa, Dirección, Referencia, Nº provisional,
  Técnico, «Lugar. calibración» con las opciones Lab. Metrocal / in situ) e
  «Información del equipo» (Dispositivo con catálogo, Fabricante / Marca,
  No. Serie, Modelo, Rango de min/max con los mensajes literales de la app,
  Código). «Unidad de medida» es un select kg/lb/g con preselección kg; la
  unidad de los patrones se espeja (en el original es la misma) y deja de
  capturarse dos veces.
- **Ambiente**: «Registro del sitio» (lugar y tiempo de estabilización en
  horas/minutos). La presión se CONSERVA (la app real no la captura y envía
  0 — defecto suyo que el libro necesita; registrado, no imitado).
- **Puntos**: suma de masa nominal por punto (Σ desde el catálogo) y
  «Copiar calibración anterior»; Repetibilidad/Excentricidad muestran la
  «Carga Lrep./Le cc =» del punto elegido y el punto es un select 1-10
  preseleccionado en 1, como la app.
- **Cierre en Resultados** (como el paso final de la app): Observaciones
  (van al certificado de ESA calibración), ¿Equipo acreditado?, «Mostrar
  tabla de conversión» (NO MOSTRAR/lb/kg) y las dos fechas con calendario.
- **Catálogo de dispositivos** `tbl_dispositivos` sembrado con el vocabulario
  real de producción (Balanza Digital, Báscula, Termobalanza, Tolva…);
  editable en Datos del método.
- Datos reales verificados en la copia: serie 2026 en NI-MC-B-0179; 727
  calibraciones B-01; 79 patrones activos / 17 inhabilitados.
- Defectos de la app NO imitados: presión en cero, pérdida de puntos
  salteados al guardar composición, copia de repetibilidad sobre
  excentricidad al cambiar de punto.
- Verificación: 21/21 Playwright (1 flaky que pasó al reintento), lint 0,
  motor intacto.

## Autenticación reforzada, clientes y panel · **COMPLETADA**

Ejecutada el 24 de diciembre de 2026.

- **Gestión de cuentas** (solo administración) con salvaguardas probadas por
  prueba unitaria: nadie se desactiva a sí mismo, nadie cambia su propio rol
  y siempre queda al menos un administrador activo. Crear cuenta, cambiar
  rol, activar/desactivar y restablecer contraseña; cambio de contraseña
  propio para cualquier rol (`POST /v1/auth/password`, permitido
  explícitamente en la política). **Toda acción es atómica con su evento de
  auditoría** (migración del adaptador de auth al patrón transaccional).
- **Invalidación real de sesiones**: la ficha lleva `iat` y toda ficha
  emitida antes del último cambio de contraseña (`password_changed_at`,
  migración 00013) se rechaza. Desactivar una cuenta ya cortaba el acceso
  por verificación por petición.
- **Módulo de clientes** (migración 00014): alta/edición/inhabilitación —
  jamás borrado — con auditoría de antes/después; el asistente autocompleta
  la dirección al elegir la empresa del catálogo. Técnico y auditor no
  escriben (verificado 403).
- **Diseño tipo panel** (como la web de referencia): barra lateral con los
  grupos «organización» (Panel de control, Calibraciones, Certificados,
  Clientes, Usuarios[admin]) y «descripción general» (Auditoría,
  Configuración); identidad al pie; «Bienvenido, {nombre}»; KPIs enlazados
  en el Panel de control; barra inferior en móvil.
- **Observabilidad**: los 500 registran su causa real en el log del servidor
  (antes se descartaba).
- **Cola offline endurecida** (hallado por los E2E): rescate de operaciones
  huérfanas en `in_flight` (navegación que mata el JS a mitad de envío) y
  envío con `keepalive` para sobrevivir a la navegación — el escenario del
  técnico pasó de 31,9 min con reintentos a 3/3 en 11,7 s sin reintentos.

## Pulido profesional del panel · **COMPLETADA**

Ejecutada el 24 de diciembre de 2026 (continuación del rediseño).

- **Sistema de feedback uniforme** con sonner (patrón de la referencia:
  cargando → éxito/error con detalle), montado globalmente; helper
  `src/lib/feedback.ts`. Aplicado a clientes, usuarios, tablas, parámetros,
  revisión y generación de PDF.
- **Componentes nuevos** (shadcn/Radix): Dialog, AlertDialog, Table,
  Skeleton. Edición y alta de clientes y usuarios **en modal**;
  habilitar/inhabilitar y desactivar cuentas con **confirmación que explica
  la consecuencia** (nada se borra, sesiones invalidadas, reversible).
- **Clientes y Usuarios** como tablas profesionales con búsqueda, avatares de
  iniciales, estados con color y esqueletos de carga.
- **Panel de control** renovado: KPIs con chips de icono por color, animación
  de entrada escalonada y hover con elevación; tarjeta «Actividad reciente»
  con las últimas calibraciones y su estado.
- Animaciones sobrias con tw-animate-css (fade/slide de entrada, zoom de
  modales); sin dependencias pesadas (se evaluó y descartó three.js por no
  aportar al dominio).
- Verificación: 21/21 Playwright (58 s), lint 0, motor intacto.

## Calibraciones y certificados con tratamiento profesional · **COMPLETADA**

Ejecutada el 24 de diciembre de 2026 (cierre del rediseño del panel).

- **Calibraciones** como tabla profesional (referencia, cliente·equipo, nº de
  certificado, estado, acciones) con búsqueda, esqueletos y estados vacíos
  guiados; **«Nueva calibración» en modal** con la lista de métodos
  (calibrar / hoja de campo).
- **Certificados**: **previsualización del certificado con formato real
  embebida en modal** (iframe del HTML del perfil elegido — el endpoint ya
  soportaba `?profile=`); descarga del PDF con icono y hash; **aprobación de
  revisión con confirmación** que explica la consecuencia (identidad sellada,
  número de serie, sigue siendo borrador); toasts en todas las acciones.
- Cabeceras de seguridad ajustadas a propósito para permitir el embebido
  PROPIO y seguir bloqueando el externo: `X-Frame-Options: SAMEORIGIN` y
  `CSP frame-ancestors 'self'; style-src 'unsafe-inline'` (el certificado
  lleva su hoja embebida); prueba de cabeceras actualizada; gateway igual.
- Verificación: 21/21 Playwright (53 s), lint 0, motor intacto.
- **Formato del certificado derivado, no elegido** (regla del sistema en
  producción): la hoja depende solo de la unidad de la escala capturada
  (g→`+ONA_kg`, kg→`+ONA_lb&kg`, lb→`+ONA_kg&lb`); la tabla en la segunda
  unidad solo se imprime si en el cierre se pidió «Mostrar tabla de
  conversión»; «¿Equipo acreditado?» afecta la nota del pie, no la hoja.
  Se eliminaron los selectores de formato del asistente y de Certificados;
  ambas pantallas muestran el formato derivado y su porqué.
- **Nota de acreditación en el pie del PDF**, con el texto literal de la
  referencia (`footer.hbs`), impresa solo cuando la captura marcó «¿Equipo
  acreditado?» — igual que `creditable` en producción. Cubierta por prueba
  unitaria (`profile_test.go`) y verificada en un PDF real.

## Banco de semillas de servicios históricos · **INFRAESTRUCTURA LISTA**

Preparado el 24 de diciembre de 2026, a la espera de los libros reales.

- **Extractor** `metrocal_re.pipeline.extract_case`: libro llenado → semilla
  JSON con las entradas del método (vacío = ausente, tipos inesperados
  detienen; mapa variable→celda tomado de una exportación de la plataforma).
- **Regresión por semillas** `scripts/seed-regression.py`: cada semilla se
  ejecuta contra una versión (compara con línea base, la crea si falta) o
  contra varias (mide el efecto de un cambio de regla). Igualdad exacta;
  colas de ausentes recortadas al comparar.
- Atajos: `make seeds-extract` y `make seeds-check` (`SEED_VERSION=`).
- Validación: ida y vuelta 29/29 entradas; la semilla extraída reproduce las
  376 variables calculadas del caso-01 sin diferencias. Hallazgo registrado:
  los `.xlsx` de `excel-reference/` son plantillas (el AppleScript cierra sin
  guardar); la referencia Excel real son los TSV/`expected.json`.
- Confidencialidad: semillas y líneas base en `references/seeds/` (gitignore);
  procedimiento versionado en `docs/validation/SEEDS.md`.
- **Pendiente**: los Excel reales del usuario en `references/seeds/excels/`.

## Semillas reales, catálogo de patrones y captura por puntos · **COMPLETADA**

Ejecutada el 24 de diciembre de 2026, sobre la base de datos del sistema
anterior (refdb) y las pantallas de referencia.

- **50 semillas de servicios reales** generadas desde refdb
  (`scripts/seed-from-refdb.py`): 49 ejecutan y 29 400+ valores quedan como
  líneas base; traducción fiel al mapeo del ERP (punto N → fila 23+N,
  composición por columnas de punto, áreas de 5 filas rellenadas con
  AUSENTES cuando el servicio capturó menos lecturas). `empuje__codigo` se
  construye con los códigos distintos en orden de aparición.
- **Hallazgo D-0009** (registrado, sin tocar el motor): un servicio sin
  prueba de excentricidad certificó en el Excel real omitiendo la
  contribución en silencio (SUMSQ ignora texto); nuestro motor falla
  ruidosamente. Pregunta abierta para Metrocal.
- Nuestro BD Patron cubre los 96 códigos de masa usados por los 50
  servicios (ningún código ausente).
- **Catálogo de patrones por método** (tabla `method_pattern`, migración
  00015, módulo Go con auditoría, página «Patrones»): 96 masas del B-01 y
  7 termohigrómetros/barómetros compartidos (`method='all'`), importados de
  la base real con su estado activo/inhabilitado
  (`scripts/load-patterns.py`). Inhabilitar retira del select sin borrar.
- **Captura por puntos como la toma de datos real**: siempre un punto por
  defecto, «Agregar punto»/«Eliminar» hasta 10; composición múltiple por
  punto con selects del catálogo (inactivos visibles pero no elegibles,
  aviso «sin valores» si el código no está en BD Patron); punto cero fijo
  de la plantilla; «patrones en uso» (empuje) DERIVADO de las composiciones;
  termohigrómetro de ambiente elegido del catálogo. Los resultados muestran
  exactamente los puntos capturados.
- Verificación: 21/21 Playwright, Go `ok`, `make lint` 0, 50 semillas
  re-ejecutadas (49 sin diferencias, 1 = D-0009).

## Tabla en la segunda unidad: investigación y arreglo · **COMPLETADA**

Ejecutada el 24 de diciembre de 2026, contra el Excel original.

- **La ingeniería inversa queda absuelta**: kU(E)!36-46 está traducida
  idéntica al original — esas filas solo calculan con el equipo en lb.
- **El fallo era de presentación nuestra**: para equipo en kg o g, el libro
  convierte la tabla principal en la hoja de impresión con
  `CONVERT(x, unidad, "lbm")`; el certificado ahora replica esa conversión
  (document.go `resultsReal`, factor 1/0.45359237 ó 1/453.59237), incluidas
  repetibilidad y excentricidad (H46/J46). Las combinaciones que el libro
  deja vacías (p. ej. g→kg) quedan vacías también.
- Verificado con el servicio real 0800 (kg→lb): tabla 22,05…220,46 lb con
  U convertida, en el HTML y en la página 2 del PDF. Prueba unitaria
  `TestResultsRealSecondaryConversion`.
- Dos hallazgos registrados: **D-0010** (las hojas lb&kg/kg&lb imprimen para
  el punto 0 la U del punto 1) y **D-0011** (el ERP no aplica el piso CMC a
  la tabla convertida; nuestro borrador sí, documentado como decisión
  provisional conservadora).
- Verificación: Go ok, lint 0, 21/21 Playwright, 50 semillas sin cambios.

## Formato del PDF verificado contra los .hbs del ERP · **COMPLETADA**

Ejecutada el 24 de diciembre de 2026. Análisis exhaustivo (confidencial) en
`references/analisis/B01-CERTIFICADO-HBS.md`: mecánica de puppeteer (carta,
márgenes 2/1/0.4/0.4 in, cabecera = membrete ± acreditado, pie con notas,
dirección y versión documental, cifrado qpdf), cuerpo del b-01.hbs (flex,
anchos, rowspan fijo 11, paginación con <br> manuales), layout con firma y
sello.

- **Alineado en nuestro borrador**: caption dentro de la retícula y
  centrado, bordes `#dddddd`, anchos 12 %/20 %, condiciones ambientales a
  dos columnas, pie con «Identificación del certificado» (pág. 1 del
  original → pie repetido aquí) y la versión documental
  `v3 Ap NI-MCPR-20 v1 2024-07-01`.
- **Divergencias deliberadas documentadas**: membrete/firma/sello/dirección
  y cifrado qpdf reservados a la emisión oficial de Metrocal; paginación
  natural en vez de los `<br>` manuales; rowspan real en vez del 11 fijo.
- **Próx. Calibr. desde el catálogo (hecho)**: puerto `PatternCatalog` en el
  dominio de métodos, adaptador en el ensamblador (`platform/server`) sobre
  el repositorio de `method_pattern`; la tabla de patrones imprime la
  próxima calibración del catálogo y «—» si el código no está — jamás otra
  fecha en su lugar.
- Verificación: lint 0, pruebas Go ok, 21/21 Playwright, PDF real del
  servicio 0800 comprobado página a página.

## Validación en Excel de las pruebas incompletas · **COMPLETADA**

Ejecutada el 24 de diciembre de 2026 con Microsoft Excel real (maquinaria de
fase 3 reutilizada sobre las semillas de refdb).

- `refdb-0746` (repetibilidad=3, excentricidad=3): 752 coincidencias,
  **0 diferencias calculadas** — las 19 líneas base de servicios con pruebas
  incompletas descansan sobre semántica verificada.
- `refdb-0800` (control completo, kg, 7 puntos): 670 coincidencias, 0
  diferencias.
- `refdb-0773` (excentricidad vacía): única diferencia calculada en
  `Calibración!C52` — Excel degrada la prueba ausente a 0, el motor conserva
  el vacío. Evidencia añadida a **D-0009** (en unidad kg esa cadena se
  propaga y el motor se detiene; en g queda protegida por SI.ERROR).
- `METROLOGICAL_QUESTIONS.md` actualizado con la evidencia de producción
  (P-02, P-05, P-06, P-08, P-11) y dos preguntas nuevas: **P-30**
  (certificar sin excentricidad) y **P-31** (sincronía catálogo de patrones
  ↔ valores de BD Patron).
- Artefactos preservados en `outputs/NI-MCIT-B-01/excel-reference-seeds/`.

## Patrones y resultados: verificación del flujo de datos · **COMPLETADA**

Ejecutada el 24 de diciembre de 2026; detalle confidencial en
`docs/metrology/NI-MCIT-B-01/PATTERN_DATA_FLOW.md`.

- Confirmado contra libro, RE y ERP: el catálogo (`method_pattern`) NO
  infiere en los resultados (solo selects y certificado); los valores que SÍ
  infieren viven en `tblbd_patronmasa` (col 5, 7, 8, 10, 12, 16, 17) y se
  editan en el editor de tablas del método, versionados y auditados.
- El libro DERIVA al crear un patrón: mpe desde la clase OIML
  (`tolerancia×0.001`), mc = mN + error, ρ desde el material
  (`tblDensidadPatron`, tabla NO importada — col 16/17 materializadas).
- Significado resuelto por evidencia: `kU(E)!E6` = ΔT de convección
  (interruptor de `u_dmconv`); `nombre_switch`="Sí" enciende el empuje.
- Pendiente de decisión (P-31): alta de patrón CALCULABLE desde la página
  «Patrones» (catálogo + fila en tblbd_patronmasa con las derivaciones
  extraídas + importar tblDensidadPatron). No se implementa sin ratificar.

## Alta de patrón calculable por extracción · **COMPLETADA** (ADR 0015)

Ejecutada el 24 de diciembre de 2026, con luz verde explícita del usuario.

- `POST /v1/versions/{id}/calculable-patterns`: se teclea lo de BD Patron
  (código, clase OIML, mN, error y U del certificado, material, fechas,
  trazabilidad) y el método deriva mc, mpe (tolerancia×0.001), deriva
  (4·mpe/3 y /√3), ρ y u(ρ) por material y los límites mN±(mpe−U); fila en
  `tblbd_patronmasa` + ficha de catálogo + bitácora, en una transacción.
- `tbl_densidadpatron` importada del libro (`scripts/load-density-table.py`).
- Prueba dorada: las entradas de la masa real de 20 mg reproducen su fila
  exacta; el alta gemela de NI-MCPM-20-10 derivó idéntico al libro y la masa
  nueva calcula en el motor (mc 19999.996, ρ 7800) y aparece en el catálogo.
- Donde el libro degrada en silencio (material desconocido → ρ 0), el alta
  se rechaza con el motivo (divergencia deliberada, documentada en el ADR).
- Interfaz: «Nueva masa patrón (calculable)» en Patrones, con selects de
  clase/nominal/material desde las tablas del método y selector de versión.
- Verificación: prueba dorada + duplicado 422 + técnico 403 + 50 semillas
  sin deriva + Playwright 21/21 + lint 0.
- **Ampliado a equipos ambientales** (`/ambient-patterns`): fila en
  `rng_bd_patron_c6_l10` + ficha en el catálogo compartido ('all');
  verificado de punta a punta (NI-MCPPT-09: el motor resuelve I9=0.3 e
  I14=1.3; duplicado 422; alta por interfaz con NI-MCPPT-10). Hallazgo: el
  libro solo admite 5 equipos ambientales y se mantenía sobrescribiendo
  filas (el 03 fue reemplazado por el 06); la plataforma crece sin límite.

## Hoja de campo alineada al formato FA · **COMPLETADA**

Ejecutada el 24 de diciembre de 2026, contra `annotation-sheets/` del ERP
(carta, márgenes 1.5/1/0.4/0.4 in, cabecera de tres celdas, pie con versión
documental).

- **Cabecera del formato FA**: empresa · «Nombre: FA» + título «(Calibración
  fuera del Alcance de Acreditación)» · «Código: No Aplica (NA)». Sin logo
  (membrete = emisión oficial).
- **Equipos ambientales precargados** del catálogo (activos) en «Patrones
  utilizados», como la hoja real; las masas se anotan en campo.
- **Pie documental honesto**: «Formato de referencia: FA, versión 1 aprobada
  el 2019-05-25 · impreso desde la plataforma Metrocal (borrador, sin valor
  de formato aprobado)».
- Al imprimir, el shell desaparece (barra lateral, encabezado y barra móvil
  con `print:hidden`): solo papel.
- Nuestra hoja conserva sus mejoras sobre la real: columnas «sin carga»,
  10 puntos de linealidad, estabilización y presión.
- Verificación: 21/21 Playwright, lint 0.

## Cobertura E2E del catálogo de patrones · **COMPLETADA**

Ejecutada el 24 de diciembre de 2026: `scenario-7-patterns.spec.ts`.

- Cubre el ciclo completo: ficha simple (alta, inhabilitar con confirmación),
  masa patrón calculable (derivados exactos: «mpe 0.0005 g · ρ 7950 kg/m³»),
  equipo ambiental, y la integración con el asistente (la masa nueva es
  elegible, suma su Σ nominal y no muestra «sin valores»; la ficha
  inhabilitada aparece deshabilitada en el select).
- Arreglo de UI que destapó: los diálogos de alta superaban la pantalla sin
  scroll (`max-h-[85vh] overflow-y-auto`) — el botón quedaba inaccesible en
  viewports bajos.
- Nota técnica: el matcher de texto de Playwright no casa de forma fiable
  con el carácter Σ; la aserción usa la porción ASCII («nominal: 100 g»).
- Suite: 8 escenarios × 3 proyectos = 24 ejecuciones en verde.

## Fase 5 — Frontend administrativo y captura móvil · **BASE IMPLEMENTADA**

Pendiente: pantallas de los módulos empresariales, formularios dinámicos,
tablas virtualizadas, escaneo de QR, captura de fotografías y **la matriz de
verificación en dispositivos reales**.

---

## Fase 6 — Configurador dinámico de métodos

Editor completo de métodos, formularios y fórmulas con Monaco, KaTeX y React
Flow. Validación inmediata contra el motor, ejecuciones de prueba y
comparación entre versiones.

---

## Fase 7 — Certificados, auditoría y aprobaciones

Plantillas versionadas, previsualización, generación de PDF con Chromium,
almacenamiento con hash, flujo de aprobación con segregación de funciones y
consulta de auditoría.

---

## Fase 8 — Ejecución paralela

La plataforma y el procedimiento original operan en paralelo sobre las mismas
calibraciones, comparando resultados hasta acumular evidencia suficiente.

---

## Fase 9 — Validación y aprobación del piloto

Aprobación técnica formal de NI-MCIT-B-01 por Metrocal. **Hasta este punto no
se emiten certificados oficiales desde la plataforma.**

---

## Fase 10 — Los otros doce métodos

Incorporación progresiva, uno a uno, reutilizando el motor genérico. Cada
método repite las fases 1, 3 y 9.

---

## Dependencias críticas abiertas

| Dependencia | Bloquea | Responsable |
|-------------|---------|-------------|
| Documentos fuente de NI-MCIT-B-01 | fases 1, 3, 8, 9 | Metrocal |
| Calibraciones históricas aprobadas y anonimizadas | fase 3 | Metrocal |
| Matriz de papeles y permisos | fase 4 | Metrocal |
| Modelo de incertidumbre | fases 2 y 3 | Metrocal |
| Volumen de operación esperado | objetivos de rendimiento | Metrocal |
| Requisitos de acreditación aplicables | fase 7 | Metrocal |
| Decisión de entorno de producción | despliegue | Metrocal |
