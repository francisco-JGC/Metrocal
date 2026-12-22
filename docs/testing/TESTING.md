# Pruebas y control de calidad

## 1. Principio

Una prueba existe para **detectar que algo se rompió**, no para subir un
porcentaje. Las pruebas no se desactivan para conseguir una compilación
verde: si una prueba falla, o el código está mal o la prueba está mal, y hay
que decidir cuál.

## 2. Estado actual (fase 0)

| Componente | Pruebas | Ejecutadas con |
|------------|---------|----------------|
| Motor (Rust) | 72 | `make engine-test` |
| Backend (Go) | 23 (26 con subpruebas) | `make api-test` |
| Frontend (React) | 8 | `make web-test` |
| Ingeniería inversa (Python) | 20 | `make re-test` |
| Contratos | 6 esquemas, 2 ejemplos, 2 OpenAPI | `make contracts` |
| Extremo a extremo | 10 comprobaciones | `make smoke` |

Cobertura total: **123 pruebas automatizadas** más la comprobación de humo de 10 puntos.

## 3. Motor de cálculo (Rust)

```bash
make engine-test     # pruebas
make engine-lint     # clippy -D warnings + rustfmt
make engine-bench    # benchmarks de Criterion
```

| Tipo | Dónde | Qué cubre |
|------|-------|-----------|
| Unitarias del lexer | `calculation-dsl/src/lexer.rs` | operadores, literales, rechazo de `$ ; @ =`, texto sin cerrar, límite de longitud |
| Unitarias del parser | `calculation-dsl/src/parser.rs` | precedencia, asociatividad, anidamiento, aridad, entradas incompletas |
| Identificadores | `calculation-dsl/src/lib.rs` | rechazo de referencias de hoja de cálculo (`A1`, `B23`) |
| Unidades | `calculation-units/src/lib.rs` | conversión, incompatibilidad de dimensiones, identidad exacta, temperatura afín |
| Políticas numéricas | `calculation-core/src/policy.rs` | modos de redondeo, decimales, cifras significativas, cero exacto |
| Grafo | `calculation-core/src/graph.rs` | orden topológico, determinismo, ciclos, autorreferencias, recálculo incremental |
| Funciones | `calculation-functions/src/lib.rs` | estadística, dominios inválidos, series con huecos, conversión |
| Integración | `calculation-core/tests/evaluacion.rs` | compilación + ejecución completas |
| Traza | `calculation-trace/tests/traza.rs` | sustitución de valores, versiones, serialización |
| Interfaz interna | `calculation-service/tests/api_interna.rs` | autenticación, validación, ejecución, errores |

### Pruebas basadas en propiedades (Proptest)

- El analizador **nunca entra en pánico**, sea cual sea la entrada.
- Un literal negativo siempre produce una negación unaria de un literal.
- El promedio de una serie siempre queda entre su mínimo y su máximo.
- Ninguna función del catálogo entra en pánico con argumentos numéricos.

### Golden master

La prueba `la_ejecucion_es_reproducible` ejecuta 50 veces el mismo método con
las mismas entradas y compara los resultados bit a bit. Cuando existan casos
históricos aprobados de Metrocal, se añadirán como casos dorados en la fase 3.

### Benchmarks

`engine/crates/calculation-core/benches/evaluacion.rs` mide compilación y
ejecución de cadenas de 10, 100 y 500 variables. **No se publican cifras como
objetivos de rendimiento**: solo sirven para comparar contra una ejecución
previa en el mismo equipo. En integración continua solo se comprueba que
compilan, porque los tiempos de un runner compartido no son comparables.

## 4. Backend (Go)

```bash
make api-test   # go test -race ./...
make api-lint   # go vet + gofmt
```

| Tipo | Qué cubre |
|------|-----------|
| Configuración | secretos obligatorios, longitudes mínimas, restricciones de producción (cookies seguras, CORS sin comodín) |
| Middleware | correlación, rechazo de caracteres de control, CORS por origen, cabeceras de seguridad, límite de tasa, RFC 9457 |
| Casos de uso | agregación de estado: dependencia crítica caída frente a no crítica |
| Adaptador HTTP | 200/503 según disponibilidad; `/healthz` responde aunque las dependencias fallen |
| Cliente del motor | presentación del token, propagación de errores remotos, sonda caída |
| **Arquitectura** | límites hexagonales verificados leyendo los `import` de cada paquete |

Las pruebas de arquitectura (`internal/architecture/boundaries_test.go`) son
la defensa contra la erosión del diseño. Si fallan, se corrige el diseño; no
se relaja la prueba.

El detector de carreras está activo siempre: la agregación de sondas se hace
en paralelo.

## 5. Frontend (React)

```bash
make web-test    # Vitest
make web-lint    # oxlint
npx tsc -b       # tipado estricto
```

| Tipo | Qué cubre |
|------|-----------|
| Cola offline | idempotencia, retroceso exponencial, FIFO, conflictos sin reintento |
| Componentes | estado de los servicios, fallo de la API sin romper la interfaz |
| Accesibilidad | `vitest-axe` sobre el árbol renderizado |

Las pruebas de IndexedDB usan `fake-indexeddb`, no un doble inventado: se
ejercita la misma API que en el navegador.

### Pendiente

- Playwright (configurado en `tests/e2e/`, sin especificaciones todavía).
- Pruebas responsive automatizadas.
- Matriz de navegadores móviles (ver `OFFLINE_SYNC.md`, sección 8).

## 6. Ingeniería inversa (Python)

```bash
make re-test   # pytest
make re-lint   # ruff + mypy --strict
```

| Tipo | Qué cubre |
|------|-----------|
| Evidencia | hash estable, manifiesto, detección de modificación y de archivo faltante |
| Referencias | celdas, rangos, hojas con espacios, literales de texto que parecen celdas |
| Inventario | recorrido de fórmulas, resolución de referencias, salida JSON |
| CLI | códigos de salida utilizables en integración continua |

Los libros de Excel de las pruebas **se generan en la propia prueba** con
openpyxl. No se usa ningún archivo real de Metrocal.

## 7. Contratos

```bash
make contracts
```

Valida que los JSON Schema compilen, que los ejemplos cumplan su esquema y
que los documentos OpenAPI sean válidos.

El ejemplo `evaluate-response.ejemplo.json` es una **respuesta real del
motor** capturada del entorno en ejecución, no un documento escrito a mano:
si el motor cambia su formato, el contrato deja de validar.

## 8. Extremo a extremo

```bash
make up && make smoke
```

Comprueba:

1. el gateway sirve el frontend;
2. la API responde a `/healthz`;
3. la API reporta disponibilidad global;
4. PostgreSQL es alcanzable desde la API;
5. el motor es alcanzable desde la API;
6. **el motor no es alcanzable desde el anfitrión**;
7. las migraciones crearon la tabla de auditoría;
8. la bitácora rechaza `UPDATE`;
9. la bitácora rechaza `DELETE`;
10. la sonda interna del binario de la API responde.

## 9. Equivalencia metrológica (fase 3)

Cuando existan casos históricos aprobados, se compararán por separado:
entradas, operaciones intermedias, resultados finales, unidades,
incertidumbre, redondeos, valores formateados e información publicada en el
certificado.

**La tolerancia se define resultado por resultado**, con aprobación del
responsable metrológico. No se acepta un porcentaje global de coincidencia.
Una discrepancia crítica impide la aprobación del método.

## 10. Integración continua

`.github/workflows/ci.yml` ejecuta, en paralelo: contratos, frontend, motor,
backend e ingeniería inversa; después construye las imágenes y levanta el
entorno completo para ejecutar la comprobación de humo.

`.github/workflows/seguridad.yml` ejecuta `npm audit`, `cargo audit`,
`govulncheck`, Gitleaks y CodeQL en cada cambio y semanalmente.
