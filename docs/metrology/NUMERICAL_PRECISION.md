# Precisión y exactitud numérica

> Documento normativo. Cualquier cambio en estas reglas altera resultados
> publicados y exige evidencia, pruebas de regresión y aprobación del
> responsable metrológico de Metrocal.

## 1. Premisa

**Rust no garantiza por sí solo equivalencia con Excel.** Tampoco la garantiza
usar aritmética decimal ni "más precisión". La equivalencia se consigue
declarando explícitamente qué aritmética se usa, dónde se redondea y con qué
criterio, y comprobándolo contra casos históricos aprobados.

## 2. Los cuatro estados que no se confunden

| Situación | Representación | Qué significa |
|-----------|----------------|---------------|
| Valor cero medido | `{"kind":"number","value":0}` | se midió y dio cero |
| Dato ausente | `{"kind":"missing"}` | no se capturó |
| Operación no aplicable | `{"kind":"not_applicable"}` | no corresponde a este caso |
| Error matemático | respuesta `422` con `evaluation_error` | el cálculo no puede completarse |

**Nunca** se sustituye un dato ausente por cero. Si un operando es ausente o
no aplicable, el resultado se propaga con ese mismo estado y se emite la
advertencia `valor_ausente_propagado`.

Un error **no** es un valor: no se devuelve `NaN`, ni infinito, ni un cero de
relleno. La ejecución se detiene y no se publica ningún resultado derivado de
la operación inválida.

## 3. Aritmética

La aritmética vigente es **IEEE 754 binary64**, la misma que usa una hoja de
cálculo. Es la única opción implementada (`Arithmetic::Binary64`).

La aritmética decimal está contemplada en el contrato pero **no
implementada**. Se incorporará solo si un método concreto lo exige y queda
documentado por qué, porque cambiar de aritmética cambia resultados.

### Consecuencias asumidas

- `0,1 + 0,2 ≠ 0,3` exactamente. Es el comportamiento de Excel y el que se
  busca reproducir.
- El orden de los sumandos altera el resultado. Por eso `suma(...)` respeta el
  orden recibido y el evaluador no reordena operaciones.
- La igualdad numérica (`==`) es **exacta**. Cualquier tolerancia metrológica
  se declara en la definición del método, nunca se esconde en el evaluador.

## 4. Política numérica versionada

Cada versión de método declara una política, y cada variable puede
sobrescribirla:

```json
{
  "id": "binary64-sin-redondeo-intermedio-v1",
  "arithmetic": "binary64",
  "intermediate_rounding": "none",
  "output_rounding": "half_away_from_zero",
  "output_precision": { "type": "decimal_places", "places": 3 }
}
```

| Campo | Valor por omisión | Efecto |
|-------|-------------------|--------|
| `intermediate_rounding` | `none` | **no se redondean los resultados intermedios** |
| `output_rounding` | `none` | el valor publicado conserva toda su precisión |
| `output_precision` | ausente | no se aplica formato |

### Modos de redondeo

| Modo | Empates | Uso típico |
|------|---------|------------|
| `none` | — | por omisión |
| `half_away_from_zero` | se alejan de cero | equivalente a `REDONDEAR` de Excel |
| `half_to_even` | van al dígito par | criterio IEEE 754, reduce sesgo acumulado |
| `toward_zero` | — | truncamiento |

`0,5 → 1` con `half_away_from_zero`; `0,5 → 0` y `1,5 → 2` con `half_to_even`.
La diferencia es sistemática, no anecdótica: elegir mal el modo sesga series
completas de mediciones.

### El valor sin formatear siempre se conserva

Cada paso de la traza guarda `raw_value` y `formatted_value` por separado. El
valor autoritativo es `raw_value`; el formateado existe para la presentación.
Un redondeo de presentación nunca propaga hacia los cálculos siguientes.

## 5. Casos límite y su tratamiento

| Caso | Comportamiento | Error / advertencia |
|------|----------------|---------------------|
| División por cero | se detiene la ejecución | `division_by_zero` |
| `0 ^ negativo` | se detiene la ejecución | `division_by_zero` |
| Base negativa con exponente no entero | se detiene | `domain_error` |
| Desbordamiento (resultado infinito) | se detiene | `non_finite_result` |
| Subdesbordamiento a cero | se acepta como cero | sin advertencia (comportamiento IEEE) |
| `raiz` de negativo | se detiene | `domain_error` |
| `ln`/`log10` de cero o negativo | se detiene | `domain_error` |
| Entrada obligatoria ausente | se detiene | `missing_input` |
| Entrada opcional ausente | se propaga como `missing` | `entrada_opcional_ausente` |
| Hueco dentro de una serie | se omite del agregado, **no cuenta como cero** | — |
| Desviación sample_value con menos de 2 valores | se detiene | `domain_error` |
| Tipo distinto al declarado | se detiene | `type_mismatch` |
| Conversión entre dimensiones distintas | se detiene | `unit_conversion` |
| Límite de nodos o pasos superado | se detiene | `execution_limit` |

`NaN` e infinito **no son representables** como valor: `Value::number()`
rechaza ambos.

## 6. Conversión de unidades

- Solo entre unidades de la misma dimensión.
- `base = valor × factor + desplazamiento`.
- La conversión a la misma unidad devuelve el valor **sin tocarlo**: no se
  multiplica por 1,0, para no introducir una operación innecesaria.
- Las conversiones de presentación quedan registradas en la traza.

## 7. Equivalencia con el procedimiento original

La validación de un método (fase 3) compara contra casos de calibración
históricos aprobados y verifica, por separado:

1. Entradas.
2. Operaciones intermedias.
3. Resultados finales.
4. Unidades.
5. Incertidumbre.
6. Redondeos.
7. Valores formateados.
8. Información publicada en el certificado.

**La tolerancia de aceptación se define resultado por resultado**, con
aprobación del responsable metrológico. No se acepta un porcentaje global de
coincidencia: "el 98 % de los valores coincide" no dice nada sobre el 2 %
restante, que puede ser justamente el resultado publicado.

**Una discrepancia crítica impide la aprobación del método.**

## 8. Discrepancias documentadas

Cuando el procedimiento escrito y la hoja de cálculo no coinciden, la
discrepancia se registra en `docs/metrology/DISCREPANCIAS.md` con:
identificación, procedimiento, fórmula de Excel, impacto, estado y resolución
aprobada. **No se corrige en silencio.**

## 9. Qué está pendiente

- Aritmética decimal (contemplada, no implementada).
- Reglas de incertidumbre como primitivas del motor: hoy se expresan como
  fórmulas; si la fase 1 muestra que necesitan tratamiento especial, se
  diseñarán con aprobación metrológica.
- Condicional perezoso `si(...)` en el catálogo de funciones.
- Tablas de referencia con búsqueda aproximada e interpolación.
