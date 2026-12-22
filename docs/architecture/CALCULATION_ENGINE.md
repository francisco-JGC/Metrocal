# Motor de cálculo

El componente más crítico del sistema. Un método de calibración se describe
con **datos versionados**; el motor los compila y los ejecuta. No existe un
motor por método.

## 1. Secuencia de procesamiento

| Paso | Dónde | Qué comprueba |
|------|-------|---------------|
| 1. Validación de la definición | `CompiledMethod::compile` | identificadores, duplicados, coherencia de declaración, unidades |
| 2. Análisis de las fórmulas | `calculation-dsl::parse` | sintaxis, profundidad, tamaño, aridad |
| 3. Resolución de referencias | `plan::validate_references` | variables inexistentes, funciones no autorizadas |
| 4. Construcción del grafo | `DependencyGraph` | dependencias directas por variable |
| 5. Detección de ciclos | `topological_order` | devuelve el ciclo concreto, no solo "hay un ciclo" |
| 6. Ordenamiento topológico | `topological_order` | orden determinista y estable |
| 7. Validación de entradas | `evaluate` | entradas obligatorias presentes y del tipo declarado |
| 8. Ejecución | `eval::evaluate` | límites de pasos y de nodos |
| 9. Resultados intermedios | `ExecutionOutcome.values` | valores sin formatear |
| 10. Traza | `TraceRecorder` | un registro por operación |

La compilación recoge **todos** los errores, no el primero: el configurador
necesita mostrarlos juntos.

## 2. Lenguaje de expresiones (DSL)

### 2.1 Qué puede hacer una expresión

- Combinar literales numéricos, de texto y booleanos.
- Referenciar variables declaradas en la versión del método.
- Invocar funciones del catálogo autorizado.
- Aplicar los operadores permitidos.

### 2.2 Qué no puede hacer

No hay `eval`, no se ejecuta código arbitrario, no hay acceso al sistema de
archivos, a la red ni a comandos del sistema. El analizador léxico rechaza
cualquier carácter fuera de la gramática: `$`, `;`, `@` y la asignación `=`
producen error.

### 2.3 Gramática

```
expresion   := o
o           := y          ( "or"  y )*
y           := comparacion( "and" comparacion )*
comparacion := aditiva    ( ("=="|"!="|"<"|"<="|">"|">=") aditiva )*
aditiva     := multiplicativa ( ("+"|"-") multiplicativa )*
multiplicativa := unaria  ( ("*"|"/") unaria )*
unaria      := ("-"|"not") unaria | potencia
potencia    := primaria   ( "^" unaria )?        // asociativa por la derecha
primaria    := numero | texto | booleano
             | identificador
             | identificador "(" argumentos ")"
             | "(" expresion ")"
```

Precedencia, de menor a mayor: `or` < `and` < comparación < `+ -` < `* /` <
unario < `^`.

### 2.4 Identificadores

Patrón: `[A-Za-z_][A-Za-z0-9_]{0,63}`.

**Se rechazan explícitamente** los identificadores con forma de celda de hoja
de cálculo (`A1`, `B23`, `ZZZ9999`). Una celda no es un concepto metrológico.
La procedencia documental se conserva en el campo `provenance` de la variable:

```json
{
  "name": "masa_patron",
  "provenance": { "sheet": "Mediciones", "cell": "B23", "note": "..." }
}
```

### 2.5 Límites

| Límite | Valor | Motivo |
|--------|-------|--------|
| Longitud de expresión | 8 192 caracteres | acota el coste del análisis |
| Profundidad de anidamiento | 64 | evita el desbordamiento de pila |
| Nodos por expresión | 2 048 | acota el coste de evaluación |
| Argumentos por llamada | 32 | detecta errores de construcción |
| Nodos por ejecución | configurable (`ENGINE_MAX_NODES`, 50 000) | protege el servicio |
| Pasos por ejecución | 5 000 | protege el servicio |

## 3. Variables

| Papel | Declara fórmula | Declara valor | Origen |
|-------|-----------------|---------------|--------|
| `input` | No (error si lo hace) | No | capturado en campo o de otro módulo |
| `constant` | No | Sí (obligatorio) | versión del método |
| `intermediate` | Sí (obligatorio) | No | calculado, no se publica |
| `result` | Sí (obligatorio) | No | calculado, se publica |

Tipos: `number`, `text`, `boolean`, `number_array`.

## 4. Catálogo de funciones

Versionado en `calculation-functions` (`CATALOG_VERSION`). Cambiar el
comportamiento de una función existente obliga a publicar una versión nueva y
a repetir las pruebas de regresión de los métodos afectados.

Los nombres del catálogo están **en español** de forma deliberada: no son
código, son el vocabulario que escribe un metrólogo en el editor de fórmulas.
Ver [ADR 0012](../adr/0012-vocabulario-del-dsl-en-espanol.md).

| Función | Aridad | Nota |
|---------|--------|------|
| `abs(x)` | 1 | |
| `raiz(x)` | 1 | error de dominio si `x < 0` |
| `potencia(b, e)` | 2 | error si `b = 0` y `e < 0`, o `b < 0` con `e` no entero |
| `exp(x)`, `ln(x)`, `log10(x)` | 1 | los logaritmos exigen `x > 0` |
| `piso(x)`, `techo(x)` | 1 | |
| `minimo(...)`, `maximo(...)` | 1+ | |
| `suma(...)` | 1+ | **respeta el orden recibido** |
| `cuenta(...)` | 1+ | cuenta valores presentes |
| `promedio(...)` | 1+ | |
| `desv_est_muestral(...)` | 2+ | divisor `n-1` |
| `desv_est_poblacional(...)` | 1+ | divisor `n` |
| `redondear(x, d)` | 2 | empates alejándose de cero (criterio de hoja de cálculo) |
| `redondear_par(x, d)` | 2 | empates al dígito par |
| `truncar(x, d)` | 2 | hacia cero |
| `convertir(x, "de", "a")` | 3 | solo entre unidades compatibles |
| `es_ausente(x)` | 1 | única función que acepta valores ausentes |

**`suma` no reordena los sumandos.** En `binary64` el orden cambia el
resultado, y reordenar rompería la equivalencia con el procedimiento original.

**Limitación conocida:** los argumentos se evalúan antes de invocar la
función. Por eso el catálogo todavía **no** incluye un condicional `si(...)`:
requiere evaluación perezosa de las ramas, con soporte del evaluador. Está
registrado como tarea pendiente de la fase 2.

## 5. Unidades

Catálogo cerrado en `calculation-units`. Cada unidad declara dimensión, factor
y desplazamiento respecto de la unidad base: `base = valor × factor +
desplazamiento`.

- Una conversión solo es válida entre unidades de la misma dimensión.
- La conversión a la misma unidad es la **identidad exacta**: no se recalcula.
- La temperatura es afín, no proporcional: `0 °C = 273,15 K`, no `0 K`.

Añadir una unidad exige evidencia documental y pruebas de regresión. No se
admiten unidades definidas ad hoc por el usuario.

## 6. Determinismo y reproducibilidad

| Garantía | Cómo se consigue |
|----------|------------------|
| Mismo orden de operaciones | orden topológico estable; ante empates, orden de declaración |
| Mismo resultado binario | `binary64` sin reordenamientos ni paralelismo en el evaluador |
| Mismas versiones registradas | cada respuesta incluye versión del motor, del núcleo y del catálogo |
| Misma entrada reproducible | el motor no consulta estado externo |

La prueba `execution_is_reproducible` ejecuta 50 veces el mismo método y
compara los resultados bit a bit.

## 7. Rendimiento

Optimizaciones previstas, en orden de aplicación:

1. Reutilización de métodos compilados (`CompiledMethod` es inmutable).
2. Reutilización de planes de ejecución entre sesiones del mismo método.
3. Recálculo incremental: `DependencyGraph::dependents_of` devuelve el
   conjunto exacto de variables afectadas por un cambio.
4. Procesamiento por lotes de sesiones.

**No se aplicará** compilación JIT, SIMD, GPU ni paralelismo dentro de una
ejecución sin evidencia de un cuello de botella real, porque cualquiera de
esas técnicas puede alterar el orden de operaciones.

Los benchmarks están en `engine/crates/calculation-core/benches/evaluation.rs`
(`make engine-bench`). Miden compilación y ejecución de cadenas de 10, 100 y
500 variables. **Sus cifras solo son comparables contra una ejecución previa
en el mismo equipo**; no se publican como objetivos de rendimiento.

## 8. Interfaz interna

| Ruta | Método | Autenticación |
|------|--------|---------------|
| `/healthz` | GET | no |
| `/readyz` | GET | no |
| `/v1/catalog/functions` | GET | token interno |
| `/v1/methods/validate` | POST | token interno |
| `/v1/calculations/evaluate` | POST | token interno |

El token (`ENGINE_INTERNAL_TOKEN`, mínimo 32 caracteres) se compara en tiempo
constante. El servicio **no arranca** sin él.
