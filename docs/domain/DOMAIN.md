# Modelo de dominio

Vocabulario común entre Metrocal y el equipo técnico. Un término usado en el
código debe significar aquí lo mismo que en el laboratorio.

> Las definiciones metrológicas recogidas aquí provienen del enunciado del
> proyecto y del uso habitual del sector. **Deben revisarse y confirmarse con
> el responsable metrológico de Metrocal** antes de que condicionen una regla
> de cálculo.

## 1. Glosario

| Término | Definición operativa |
|---------|----------------------|
| **Calibración** | Operación que establece la relación entre los valores indicados por un instrumento y los valores de un patrón de referencia, con sus incertidumbres asociadas. |
| **Instrumento** | Equipo del cliente que se somete a calibración. |
| **Patrón** | Equipo de referencia de Metrocal, con trazabilidad y certificado vigente. |
| **Certificado de patrón** | Documento que acredita la calibración de un patrón, con fecha de vencimiento. |
| **Método de calibración** | Procedimiento técnico que define qué se mide, cómo se calcula y cómo se reporta. Ejemplo: `NI-MCIT-B-01`. |
| **Versión de método** | Instancia concreta e inmutable de un método, con sus variables, fórmulas y políticas. |
| **Orden de trabajo** | Compromiso con un cliente para calibrar uno o varios instrumentos. |
| **Sesión de calibración** | Ejecución concreta de un método sobre un instrumento, en una fecha, por un técnico. |
| **Medición** | Dato capturado durante una sesión. |
| **Condiciones ambientales** | Temperatura, humedad y presión durante la sesión; pueden intervenir en el cálculo. |
| **Evidencia** | Fotografía, documento o archivo que respalda una sesión. |
| **Ejecución de cálculo** | Invocación del motor para una sesión, con sus entradas y versiones. |
| **Traza de cálculo** | Registro paso a paso de cómo se obtuvo cada resultado. |
| **Incertidumbre** | Parámetro que caracteriza la dispersión de los valores atribuibles al mensurando. |
| **Certificado** | Documento emitido al cliente con los resultados aprobados. |
| **Aprobación** | Acto por el que una persona autorizada acepta un resultado o una versión de método. |
| **Caso de regresión** | Conjunto de entradas y resultados esperados que debe seguir cumpliendo una versión de método. |

## 2. Entidades y relaciones

```
Customer 1───* Instrument 1───* WorkOrder 1───* CalibrationSession
                                                      │
                            CalibrationMethod         │ 1
                                   │ 1                │
                                   ▼ *                ▼ *
                            MethodVersion ◀──────── CalculationRun ──1──▶ CalculationTrace
                                   │                     │
                   ┌───────────────┼─────────────┐       │ 1
                   ▼               ▼             ▼       ▼ 0..1
               Variable         Formula   ReferenceTable  Certificate
                                            Version            │
                                                               ▼ *
   Standard 1───* StandardCertificate                      Approval
```

`CalibrationSession` reúne `Measurement`, `EnvironmentalCondition` y
`Evidence`. `CalculationRun` registra la versión exacta del método, del motor
y del catálogo de funciones usados.

## 3. Ciclo de vida de una versión de método

```
Borrador ──▶ En validación ──▶ En revisión ──▶ Aprobado ──▶ Vigente ──▶ Retirado
    ▲              │                 │
    └──────────────┴─────────────────┘  (devolución con observaciones)
```

| Estado | Qué permite |
|--------|-------------|
| **Borrador** | edición libre; no ejecutable en producción |
| **En validación** | se ejecutan los casos de regresión y la comparación con casos históricos |
| **En revisión** | revisión técnica por una persona distinta del editor |
| **Aprobado** | **inmutable**; cualquier cambio genera una versión nueva |
| **Vigente** | la versión que se aplica a las nuevas calibraciones |
| **Retirado** | ya no se usa para nuevas calibraciones; **los certificados históricos siguen vinculados a ella** |

Reglas:

- Una versión aprobada no se modifica desde la aplicación.
- Modificar un método **nunca** altera certificados históricos.
- El editor de un método no puede aprobar sus propios cambios.
- No se puede publicar una versión con referencias sin resolver o con errores
  de compilación.

## 4. Ciclo de vida de una calibración

```
Planificada ──▶ En captura ──▶ Calculada ──▶ En revisión ──▶ Aprobada ──▶ Certificada
                     │                            │
                     └── borrador local (offline) └── devuelta con observaciones
```

Una calibración queda vinculada permanentemente a:

- versión exacta del método,
- versión del motor y del catálogo de funciones,
- mediciones originales,
- constantes y tablas de referencia utilizadas,
- información vigente de los patrones en esa fecha,
- política de precisión aplicada,
- resultados intermedios y finales,
- perfil de certificado,
- usuario responsable, fecha y aprobaciones.

Con esos datos la ejecución es reproducible años después.

## 5. Papeles previstos

| Papel | Puede | No puede |
|-------|-------|----------|
| **Técnico** | capturar mediciones, ejecutar cálculos, adjuntar evidencias | aprobar resultados ni emitir certificados |
| **Revisor técnico** | revisar y devolver con observaciones | aprobar lo que él mismo capturó |
| **Responsable metrológico** | aprobar versiones de método y resultados | — |
| **Editor de métodos** | crear y editar versiones en borrador | aprobar sus propios cambios |
| **Administrador** | gestionar usuarios, clientes, instrumentos y patrones | aprobar resultados metrológicos |
| **Auditor** | consultar todo, incluida la traza y la bitácora | modificar nada |

La asignación definitiva de permisos requiere confirmación de Metrocal.

## 6. Invariantes del dominio

1. Una medición nunca se sobrescribe: se corrige con una versión nueva y la
   anterior queda registrada.
2. Una calibración no puede aprobarse si su método no está vigente.
3. Un patrón con certificado vencido no puede usarse en una calibración nueva.
4. Un certificado emitido no se modifica: se anula y se emite otro.
5. La traza de una ejecución es inmutable.
6. Un resultado publicado siempre tiene traza asociada.

## 7. Lo que todavía no está decidido

- Estructura exacta de las tablas de referencia por método.
- Modelo de incertidumbre: hoy se expresa con fórmulas; está por determinar si
  necesita primitivas propias en el motor.
- Reglas de vencimiento y alerta de patrones.
- Flujo de aprobación con más de dos niveles.
- Tratamiento de recalibraciones y de calibraciones anuladas.

Cada uno requiere aclaración de Metrocal antes de implementarse.
