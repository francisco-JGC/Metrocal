//! Catalogo de funciones autorizadas del DSL.
//!
//! Solo contiene operaciones **genericas** (aritmetica, estadistica basica,
//! redondeo y conversion de unidades). Ninguna funcion implementa una regla
//! metrologica de un metodo concreto: esas reglas se expresan como formulas en
//! la definicion versionada del metodo.
//!
//! El catalogo esta versionado ([`CATALOG_VERSION`]). Cambiar el comportamiento
//! de una funcion existente obliga a publicar una version nueva y a repetir las
//! pruebas de regresion de los metodos afectados.
//!
//! Limitacion conocida de esta version: los argumentos se evaluan antes de
//! invocar la funcion (evaluacion estricta). Por ello el catalogo todavia **no**
//! incluye un condicional `si(...)`: requeriria evaluacion perezosa de las
//! ramas y se implementara con soporte del evaluador.

#![deny(missing_docs)]
#![cfg_attr(
    test,
    allow(
        clippy::panic,
        clippy::unwrap_used,
        clippy::expect_used,
        clippy::indexing_slicing,
        clippy::float_cmp
    )
)]

use calculation_core::error::EvaluationError;
use calculation_core::registry::{CallContext, FunctionRegistry, FunctionSignature};
use calculation_core::table::ReferenceTable;
use calculation_core::value::Value;
use calculation_units::Unit;

/// Version del catalogo de funciones. Se registra en cada ejecucion.
pub const CATALOG_VERSION: &str = "funciones-v1";

const SIGNATURES: &[FunctionSignature] = &[
    FunctionSignature {
        name: "abs",
        min_args: 1,
        max_args: Some(1),
        description: "valor absoluto",
    },
    FunctionSignature {
        name: "raiz",
        min_args: 1,
        max_args: Some(1),
        description: "raiz cuadrada; el argumento debe ser no negativo",
    },
    FunctionSignature {
        name: "potencia",
        min_args: 2,
        max_args: Some(2),
        description: "base elevada a un exponente",
    },
    FunctionSignature {
        name: "exp",
        min_args: 1,
        max_args: Some(1),
        description: "exponencial natural",
    },
    FunctionSignature {
        name: "ln",
        min_args: 1,
        max_args: Some(1),
        description: "logaritmo natural; el argumento debe ser positivo",
    },
    FunctionSignature {
        name: "log10",
        min_args: 1,
        max_args: Some(1),
        description: "logaritmo decimal; el argumento debe ser positivo",
    },
    FunctionSignature {
        name: "minimo",
        min_args: 1,
        max_args: None,
        description: "menor valor de la serie",
    },
    FunctionSignature {
        name: "maximo",
        min_args: 1,
        max_args: None,
        description: "mayor valor de la serie",
    },
    FunctionSignature {
        name: "suma",
        min_args: 1,
        max_args: None,
        description: "suma de la serie, en el orden recibido",
    },
    FunctionSignature {
        name: "cuenta",
        min_args: 1,
        max_args: None,
        description: "numero de valores numericos presentes",
    },
    FunctionSignature {
        name: "promedio",
        min_args: 1,
        max_args: None,
        description: "media aritmetica de la serie",
    },
    FunctionSignature {
        name: "desv_est_muestral",
        // Un unico argumento es valido cuando es una serie: la exigencia de
        // "al menos dos valores" se comprueba sobre la serie aplanada.
        min_args: 1,
        max_args: None,
        description: "desviacion estandar muestral (divisor n-1)",
    },
    FunctionSignature {
        name: "desv_est_poblacional",
        min_args: 1,
        max_args: None,
        description: "desviacion estandar poblacional (divisor n)",
    },
    FunctionSignature {
        name: "elegir",
        min_args: 2,
        max_args: None,
        description: "selecciona la opcion n-esima (indice 1); CHOOSE de Excel",
    },
    FunctionSignature {
        name: "buscar_serie",
        min_args: 3,
        max_args: Some(3),
        description: "busqueda exacta de una clave en una serie, devuelve el valor paralelo",
    },
    FunctionSignature {
        name: "redondear",
        min_args: 2,
        max_args: Some(2),
        description: "redondeo al mas cercano, empates alejandose de cero",
    },
    FunctionSignature {
        name: "redondear_par",
        min_args: 2,
        max_args: Some(2),
        description: "redondeo al mas cercano, empates al digito par",
    },
    FunctionSignature {
        name: "truncar",
        min_args: 2,
        max_args: Some(2),
        description: "trunca hacia cero al numero de decimales indicado",
    },
    FunctionSignature {
        name: "piso",
        min_args: 1,
        max_args: Some(1),
        description: "mayor entero menor o igual",
    },
    FunctionSignature {
        name: "techo",
        min_args: 1,
        max_args: Some(1),
        description: "menor entero mayor o igual",
    },
    FunctionSignature {
        name: "convertir",
        min_args: 3,
        max_args: Some(3),
        description: "convierte un valor entre unidades compatibles del catalogo",
    },
    FunctionSignature {
        name: "es_ausente",
        min_args: 1,
        max_args: Some(1),
        description: "indica si el valor es ausente o no aplicable",
    },
    // --- Busquedas en tablas de referencia ---
    FunctionSignature {
        name: "buscar_v",
        min_args: 3,
        max_args: Some(5),
        description: "busca una clave en una tabla y devuelve otra columna; \
                      el quinto argumento elige la columna de busqueda",
    },
    FunctionSignature {
        name: "coincidir",
        min_args: 2,
        max_args: Some(4),
        description: "numero de fila donde aparece una clave en una columna de la tabla",
    },
    FunctionSignature {
        name: "indice",
        min_args: 3,
        max_args: Some(3),
        description: "valor de una tabla por fila y columna",
    },
    FunctionSignature {
        name: "contar_si",
        min_args: 2,
        max_args: Some(2),
        description: "cuenta los valores de una serie iguales al criterio",
    },
    // --- Agregacion ---
    FunctionSignature {
        name: "suma_cuadrados",
        min_args: 1,
        max_args: None,
        description: "suma de los cuadrados de la serie, en el orden recibido",
    },
    // --- Texto y presentacion ---
    FunctionSignature {
        name: "concatenar",
        min_args: 1,
        max_args: None,
        description: "une varios valores en un texto",
    },
    FunctionSignature {
        name: "texto_fijo",
        min_args: 2,
        max_args: Some(2),
        description: "formatea un numero como TEXTO; es presentacion, no calculo",
    },
    FunctionSignature {
        name: "buscar_texto",
        min_args: 2,
        max_args: Some(3),
        description: "posicion de un texto dentro de otro; 0 si no aparece",
    },
    // --- Colecciones y bloques ---
    FunctionSignature {
        name: "columna",
        min_args: 2,
        max_args: Some(2),
        description: "devuelve una columna completa de una tabla como serie",
    },
    FunctionSignature {
        name: "excluir",
        min_args: 2,
        max_args: Some(2),
        description: "devuelve la serie sin los elementos iguales al valor indicado",
    },
    FunctionSignature {
        name: "elemento",
        min_args: 2,
        max_args: Some(2),
        description: "devuelve el elemento i-esimo de una serie, empezando en 1",
    },
];

/// Funciones que devuelven texto formateado y, por tanto, **no** son
/// resultados de calculo. El motor conserva el valor crudo por separado.
pub const PRESENTATION_FUNCTIONS: &[&str] = &["texto_fijo", "concatenar"];

/// Funciones que necesitan una tabla de referencia.
pub const TABLE_FUNCTIONS: &[&str] = &["buscar_v", "coincidir", "indice"];

/// Catalogo estandar del motor.
#[derive(Debug, Default, Clone, Copy)]
pub struct StandardFunctions;

impl FunctionRegistry for StandardFunctions {
    fn signature(&self, name: &str) -> Option<&FunctionSignature> {
        SIGNATURES.iter().find(|s| s.name == name)
    }

    fn call(
        &self,
        name: &str,
        args: &[Value],
        call: &CallContext<'_>,
    ) -> Result<Value, EvaluationError> {
        let context = call.variable;
        // `es_ausente` es la unica funcion que acepta valores ausentes.
        if name == "es_ausente" {
            return Ok(Value::Boolean(args.first().is_some_and(Value::is_absent)));
        }

        let Some(signature) = self.signature(name) else {
            return Err(EvaluationError::DomainError {
                context: context.to_owned(),
                function: name.to_owned(),
                detail: "funcion no autorizada".to_owned(),
            });
        };
        if !signature.accepts(args.len()) {
            return Err(EvaluationError::DomainError {
                context: context.to_owned(),
                function: name.to_owned(),
                detail: format!(
                    "se esperaban {} argumentos, se recibieron {}",
                    signature.arity_description(),
                    args.len()
                ),
            });
        }

        // Si algun argumento esta ausente, el resultado se propaga como ausente.
        if let Some(absent) = args.iter().find(|v| v.is_absent()) {
            return Ok(absent.clone());
        }

        match name {
            "convertir" => convertir(args, context),
            "redondear" | "redondear_par" | "truncar" => redondeo(name, args, context),
            "buscar_v" | "coincidir" | "indice" | "columna" => table_function(name, args, call),
            "excluir" => excluir(args, context),
            "elemento" => elemento(args, context),
            "elegir" => elegir(args, context),
            "buscar_serie" => buscar_serie(args, context),
            "contar_si" => contar_si(args, context),
            "concatenar" => Ok(Value::Text(concatenar(args))),
            "texto_fijo" => texto_fijo(args, context),
            "buscar_texto" => buscar_texto(args, context),
            _ => numeric_function(name, args, context),
        }
    }

    fn catalog(&self) -> Vec<FunctionSignature> {
        SIGNATURES.to_vec()
    }

    fn version(&self) -> &str {
        CATALOG_VERSION
    }
}

fn numeric_function(name: &str, args: &[Value], context: &str) -> Result<Value, EvaluationError> {
    // Las agregaciones reproducen a SUM/COUNT/AVERAGE... de Excel sobre
    // rangos: el texto y los logicos dentro de una serie se ignoran (una
    // formula de columna que produce "" no contamina la suma del punto).
    // Fuera de una serie el tipado sigue siendo estricto.
    let lenient = matches!(
        name,
        "suma"
            | "cuenta"
            | "promedio"
            | "maximo"
            | "minimo"
            | "suma_cuadrados"
            | "desv_est_muestral"
            | "desv_est_poblacional"
    );
    let series = if lenient {
        flatten_numbers_lenient(name, args, context)?
    } else {
        flatten_numbers(name, args, context)?
    };

    let value = match name {
        "abs" => single(name, &series, context)?.abs(),
        "raiz" => {
            let x = single(name, &series, context)?;
            if x < 0.0 {
                return Err(domain(
                    context,
                    name,
                    "la raiz cuadrada exige un valor no negativo",
                ));
            }
            x.sqrt()
        }
        "potencia" => {
            let (base, exponent) = pair(name, &series, context)?;
            if base == 0.0 && exponent < 0.0 {
                return Err(EvaluationError::DivisionByZero {
                    context: context.to_owned(),
                });
            }
            if base < 0.0 && exponent.fract() != 0.0 {
                return Err(domain(
                    context,
                    name,
                    "base negativa con exponente no entero",
                ));
            }
            base.powf(exponent)
        }
        "exp" => single(name, &series, context)?.exp(),
        "ln" => {
            let x = single(name, &series, context)?;
            if x <= 0.0 {
                return Err(domain(
                    context,
                    name,
                    "el logaritmo exige un valor positivo",
                ));
            }
            x.ln()
        }
        "log10" => {
            let x = single(name, &series, context)?;
            if x <= 0.0 {
                return Err(domain(
                    context,
                    name,
                    "el logaritmo exige un valor positivo",
                ));
            }
            x.log10()
        }
        "piso" => single(name, &series, context)?.floor(),
        "techo" => single(name, &series, context)?.ceil(),
        "minimo" => series.iter().copied().fold(f64::INFINITY, f64::min),
        "maximo" => series.iter().copied().fold(f64::NEG_INFINITY, f64::max),
        // La suma respeta el orden recibido: reordenar cambiaria el resultado
        // en binary64 y romperia la equivalencia con el procedimiento original.
        "suma" => series.iter().fold(0.0, |acc, x| acc + x),
        "cuenta" => series.len() as f64,
        "suma_cuadrados" => series.iter().fold(0.0, |acc, x| acc + x * x),
        "promedio" => {
            if series.is_empty() {
                return Err(domain(context, name, "la serie esta vacia"));
            }
            series.iter().fold(0.0, |acc, x| acc + x) / series.len() as f64
        }
        "desv_est_muestral" => standard_deviation(&series, 1, name, context)?,
        "desv_est_poblacional" => standard_deviation(&series, 0, name, context)?,
        other => return Err(domain(context, other, "funcion no implementada")),
    };

    finite(context, name, value)
}

fn redondeo(name: &str, args: &[Value], context: &str) -> Result<Value, EvaluationError> {
    let numbers = flatten_numbers(name, args, context)?;
    let (value, places) = pair(name, &numbers, context)?;
    if places.fract() != 0.0 || !(-15.0..=15.0).contains(&places) {
        return Err(domain(
            context,
            name,
            "el numero de decimales debe ser un entero entre -15 y 15",
        ));
    }
    let mode = match name {
        "redondear" => calculation_core::policy::RoundingMode::HalfAwayFromZero,
        "redondear_par" => calculation_core::policy::RoundingMode::HalfToEven,
        _ => calculation_core::policy::RoundingMode::TowardZero,
    };
    finite(
        context,
        name,
        calculation_core::policy::round(value, mode, Some(places as i32)),
    )
}

fn convertir(args: &[Value], context: &str) -> Result<Value, EvaluationError> {
    let (Some(Value::Number(value)), Some(Value::Text(from)), Some(Value::Text(to))) =
        (args.first(), args.get(1), args.get(2))
    else {
        return Err(EvaluationError::TypeMismatch {
            context: context.to_owned(),
            expected: "convertir(numero, \"unidad_origen\", \"unidad_destino\")".to_owned(),
            received: args
                .iter()
                .map(Value::type_name)
                .collect::<Vec<_>>()
                .join(", "),
        });
    };

    let source = Unit::parse(from).map_err(|e| EvaluationError::UnitConversion {
        context: context.to_owned(),
        reason: e.to_string(),
    })?;
    let target = Unit::parse(to).map_err(|e| EvaluationError::UnitConversion {
        context: context.to_owned(),
        reason: e.to_string(),
    })?;
    let converted =
        source
            .convert(*value, &target)
            .map_err(|e| EvaluationError::UnitConversion {
                context: context.to_owned(),
                reason: e.to_string(),
            })?;
    finite(context, "convertir", converted)
}

fn standard_deviation(
    series: &[f64],
    delta_degrees_of_freedom: usize,
    name: &str,
    context: &str,
) -> Result<f64, EvaluationError> {
    if series.len() <= delta_degrees_of_freedom {
        return Err(domain(
            context,
            name,
            "la serie no tiene suficientes valores para la desviacion solicitada",
        ));
    }
    let n = series.len() as f64;
    let mean = series.iter().fold(0.0, |acc, x| acc + x) / n;
    let sum_squares = series
        .iter()
        .fold(0.0, |acc, x| acc + (x - mean) * (x - mean));
    let divisor = n - delta_degrees_of_freedom as f64;
    Ok((sum_squares / divisor).sqrt())
}

/// `elegir(indice, opcion_1, ..., opcion_n)`: CHOOSE de Excel.
///
/// El indice es 1-based y se trunca como hace Excel. Un indice fuera del
/// rango de opciones es un error de dominio (en Excel, `#VALUE!`), capturable
/// con `si_error`. Todas las opciones se evaluan antes de elegir: a
/// diferencia de Excel, esta funcion no es perezosa.
fn elegir(args: &[Value], context: &str) -> Result<Value, EvaluationError> {
    let index = match args.first() {
        Some(Value::Number(n)) => *n,
        other => {
            return Err(EvaluationError::TypeMismatch {
                context: context.to_owned(),
                expected: "numero como indice de `elegir`".to_owned(),
                received: other.map_or("nada", |v| v.type_name()).to_owned(),
            });
        }
    };
    let position = index.trunc();
    if position < 1.0 || position as usize >= args.len() {
        return Err(domain(
            context,
            "elegir",
            &format!(
                "el indice {index} esta fuera del rango de {} opciones",
                args.len() - 1
            ),
        ));
    }
    args.get(position as usize).cloned().ok_or_else(|| {
        domain(
            context,
            "elegir",
            "el indice quedo fuera de rango tras la validacion",
        )
    })
}

/// `buscar_serie(clave, claves, valores)`: busqueda exacta sobre series.
///
/// Equivale a un VLOOKUP exacto cuyo rango es una tabla *derivada* (columnas
/// de bloque calculadas). Devuelve el valor de `valores` en la posicion de la
/// primera coincidencia de `clave` dentro de `claves`; si la clave no existe,
/// devuelve `no_aplicable`, igual que `buscar_v`.
fn buscar_serie(args: &[Value], context: &str) -> Result<Value, EvaluationError> {
    let (Some(key), Some(Value::Array(keys)), Some(Value::Array(values))) =
        (args.first(), args.get(1), args.get(2))
    else {
        return Err(EvaluationError::TypeMismatch {
            context: context.to_owned(),
            expected: "clave, serie de claves y serie de valores para `buscar_serie`".to_owned(),
            received: args
                .iter()
                .map(Value::type_name)
                .collect::<Vec<_>>()
                .join(", "),
        });
    };
    if keys.len() != values.len() {
        return Err(domain(
            context,
            "buscar_serie",
            &format!(
                "las series deben medir lo mismo: {} claves frente a {} valores",
                keys.len(),
                values.len()
            ),
        ));
    }
    let haystack: Vec<&Value> = keys.iter().collect();
    match exact_position(&haystack, key) {
        None => Ok(Value::NotApplicable),
        Some(position) => Ok(values.get(position - 1).cloned().unwrap_or(Value::Missing)),
    }
}

/// Aplana series ignorando texto y logicos, como las agregaciones de Excel
/// sobre rangos. Los huecos (`ausente`/`no_aplicable`) tampoco cuentan.
fn flatten_numbers_lenient(
    name: &str,
    args: &[Value],
    context: &str,
) -> Result<Vec<f64>, EvaluationError> {
    let mut out = Vec::with_capacity(args.len());
    for arg in args {
        match arg {
            Value::Number(n) => out.push(*n),
            Value::Array(items) => {
                for item in items {
                    if let Value::Number(n) = item {
                        out.push(*n);
                    }
                    // Texto, logicos y huecos se ignoran, como hace Excel con
                    // SUM/COUNT/AVERAGE sobre un rango.
                }
            }
            other if other.is_absent() => {}
            other => {
                return Err(EvaluationError::TypeMismatch {
                    context: context.to_owned(),
                    expected: format!("numero o serie para `{name}`"),
                    received: other.type_name().to_owned(),
                });
            }
        }
    }
    Ok(out)
}

fn flatten_numbers(name: &str, args: &[Value], context: &str) -> Result<Vec<f64>, EvaluationError> {
    let mut out = Vec::with_capacity(args.len());
    for arg in args {
        match arg {
            Value::Number(n) => out.push(*n),
            Value::Array(items) => {
                for item in items {
                    match item {
                        Value::Number(n) => out.push(*n),
                        // Un hueco dentro de una serie no se cuenta como cero.
                        other if other.is_absent() => {}
                        other => {
                            return Err(EvaluationError::TypeMismatch {
                                context: context.to_owned(),
                                expected: format!("serie numerica para `{name}`"),
                                received: other.type_name().to_owned(),
                            });
                        }
                    }
                }
            }
            other => {
                return Err(EvaluationError::TypeMismatch {
                    context: context.to_owned(),
                    expected: format!("numero o serie numerica para `{name}`"),
                    received: other.type_name().to_owned(),
                });
            }
        }
    }
    Ok(out)
}

fn single(name: &str, series: &[f64], context: &str) -> Result<f64, EvaluationError> {
    series
        .first()
        .copied()
        .ok_or_else(|| domain(context, name, "se esperaba un valor numerico"))
}

fn pair(name: &str, series: &[f64], context: &str) -> Result<(f64, f64), EvaluationError> {
    match (series.first(), series.get(1)) {
        (Some(a), Some(b)) => Ok((*a, *b)),
        _ => Err(domain(context, name, "se esperaban dos valores numericos")),
    }
}

fn domain(context: &str, function: &str, detail: &str) -> EvaluationError {
    EvaluationError::DomainError {
        context: context.to_owned(),
        function: function.to_owned(),
        detail: detail.to_owned(),
    }
}

fn finite(context: &str, name: &str, value: f64) -> Result<Value, EvaluationError> {
    if value.is_finite() {
        Ok(Value::Number(value))
    } else {
        Err(EvaluationError::NonFiniteResult {
            context: context.to_owned(),
            reason: format!("`{name}` produjo un resultado no finito"),
        })
    }
}

// ---------------------------------------------------------------------------
// Busquedas en tablas de referencia
// ---------------------------------------------------------------------------

/// Nombre de tabla tomado de un argumento de texto.
fn table_name(
    value: Option<&Value>,
    context: &str,
    function: &str,
) -> Result<String, EvaluationError> {
    match value {
        Some(Value::Text(name)) => Ok(name.clone()),
        other => Err(EvaluationError::TypeMismatch {
            context: context.to_owned(),
            expected: format!("nombre de tabla en texto para `{function}`"),
            received: other.map_or("ausente", Value::type_name).to_owned(),
        }),
    }
}

/// Entero positivo tomado de un argumento numerico.
fn positive_index(
    value: Option<&Value>,
    context: &str,
    function: &str,
    what: &str,
) -> Result<usize, EvaluationError> {
    let number = value
        .and_then(Value::as_number)
        .ok_or_else(|| EvaluationError::TypeMismatch {
            context: context.to_owned(),
            expected: format!("{what} numerico para `{function}`"),
            received: value.map_or("ausente", Value::type_name).to_owned(),
        })?;
    if number.fract() != 0.0 || number < 1.0 {
        return Err(domain(
            context,
            function,
            &format!("{what} debe ser un entero mayor o igual que 1"),
        ));
    }
    Ok(number as usize)
}

/// Compara dos valores para las busquedas. Solo numeros y texto.
fn compare(left: &Value, right: &Value) -> Option<std::cmp::Ordering> {
    match (left, right) {
        (Value::Number(a), Value::Number(b)) => a.partial_cmp(b),
        (Value::Text(a), Value::Text(b)) => Some(a.to_lowercase().cmp(&b.to_lowercase())),
        (Value::Boolean(a), Value::Boolean(b)) => Some(a.cmp(b)),
        _ => None,
    }
}

/// Busqueda aproximada: mayor valor menor o igual que la clave.
///
/// Exige que la columna este **ordenada de forma ascendente**. Excel no lo
/// comprueba y devuelve un resultado arbitrario cuando no lo esta; aqui se
/// devuelve un error. Es una divergencia deliberada: replicar un resultado
/// arbitrario en un sistema metrologico seria peor que detenerse.
fn approximate_position(
    column: &[&Value],
    key: &Value,
    table: &str,
    context: &str,
    function: &str,
) -> Result<Option<usize>, EvaluationError> {
    let mut found: Option<usize> = None;
    let mut previous: Option<&Value> = None;
    for (index, candidate) in column.iter().enumerate() {
        if let Some(earlier) = previous
            && compare(earlier, candidate) == Some(std::cmp::Ordering::Greater)
        {
            return Err(domain(
                context,
                function,
                &format!(
                    "la busqueda aproximada exige la columna ordenada de forma \
                     ascendente, y la tabla `{table}` no lo esta en la fila {}",
                    index + 1
                ),
            ));
        }
        previous = Some(candidate);
        match compare(candidate, key) {
            Some(std::cmp::Ordering::Greater) => {}
            Some(_) => found = Some(index + 1),
            None => {}
        }
    }
    Ok(found)
}

/// Modo de una busqueda sobre una columna.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum SearchMode {
    /// Coincidencia exacta.
    Exact,
    /// Mayor valor menor o igual que la clave; columna ascendente.
    Ascending,
    /// Menor valor mayor o igual que la clave; columna descendente.
    Descending,
}

/// Interpreta el argumento de modo de `buscar_v` y `coincidir`.
///
/// Admite un booleano (`verdadero` = exacta, `falso` = aproximada
/// ascendente; OJO: es el criterio inverso al `range_lookup` de Excel, por
/// legibilidad para el metrologo) o un texto explicito, que es la forma
/// que emite el traductor y la recomendada.
fn search_mode(
    value: Option<&Value>,
    context: &str,
    function: &str,
) -> Result<SearchMode, EvaluationError> {
    match value {
        None => Ok(SearchMode::Exact),
        Some(Value::Boolean(true)) => Ok(SearchMode::Exact),
        Some(Value::Boolean(false)) => Ok(SearchMode::Ascending),
        Some(Value::Text(text)) => match text.trim().to_lowercase().as_str() {
            "exacta" => Ok(SearchMode::Exact),
            "ascendente" => Ok(SearchMode::Ascending),
            "descendente" => Ok(SearchMode::Descending),
            other => Err(domain(
                context,
                function,
                &format!(
                    "modo de busqueda desconocido: `{other}` (use exacta, ascendente o descendente)"
                ),
            )),
        },
        Some(other) => Err(EvaluationError::TypeMismatch {
            context: context.to_owned(),
            expected: format!("booleano o texto de modo para `{function}`"),
            received: other.type_name().to_owned(),
        }),
    }
}

/// Busqueda aproximada descendente: menor valor mayor o igual que la clave.
///
/// Es la semantica de `MATCH(...; -1)` de Excel. Exige la columna ordenada de
/// forma descendente; si no lo esta, se devuelve un error en lugar del
/// resultado arbitrario que daria Excel.
fn descending_position(
    column: &[&Value],
    key: &Value,
    table: &str,
    context: &str,
    function: &str,
) -> Result<Option<usize>, EvaluationError> {
    let mut found: Option<usize> = None;
    let mut previous: Option<&Value> = None;
    for (index, candidate) in column.iter().enumerate() {
        if let Some(earlier) = previous
            && compare(earlier, candidate) == Some(std::cmp::Ordering::Less)
        {
            return Err(domain(
                context,
                function,
                &format!(
                    "la busqueda descendente exige la columna ordenada de mayor a \
                     menor, y la tabla `{table}` no lo esta en la fila {}",
                    index + 1
                ),
            ));
        }
        previous = Some(candidate);
        match compare(candidate, key) {
            Some(std::cmp::Ordering::Less) => break,
            Some(_) => found = Some(index + 1),
            None => {}
        }
    }
    Ok(found)
}

/// Busqueda exacta: primera coincidencia.
fn exact_position(column: &[&Value], key: &Value) -> Option<usize> {
    column
        .iter()
        .position(|candidate| compare(candidate, key) == Some(std::cmp::Ordering::Equal))
        .map(|position| position + 1)
}

fn resolve_table<'a>(
    call: &'a CallContext<'_>,
    name: &str,
    context: &str,
) -> Result<&'a ReferenceTable, EvaluationError> {
    call.tables
        .get(name)
        .map_err(|error| EvaluationError::DomainError {
            context: context.to_owned(),
            function: "tabla".to_owned(),
            detail: error.to_string(),
        })
}

/// Despacha las funciones que operan sobre tablas de referencia.
fn table_function(
    name: &str,
    args: &[Value],
    call: &CallContext<'_>,
) -> Result<Value, EvaluationError> {
    let context = call.variable;
    match name {
        // buscar_v(clave, "tabla", columna_resultado, modo, columna_clave)
        "buscar_v" => {
            let table_id = table_name(args.get(1), context, name)?;
            let table = resolve_table(call, &table_id, context)?;
            let column = positive_index(args.get(2), context, name, "columna")?;
            if column > table.width() {
                return Err(domain(
                    context,
                    name,
                    &format!(
                        "la tabla `{table_id}` tiene {} columnas y se pidio la {column}",
                        table.width()
                    ),
                ));
            }
            let mode = search_mode(args.get(3), context, name)?;
            // La columna de busqueda es la primera salvo que se indique otra:
            // los rangos de Excel como `tbl[[ColB]:[ColF]]` buscan en ColB.
            let key_column = match args.get(4) {
                None => 1,
                Some(_) => positive_index(args.get(4), context, name, "columna de clave")?,
            };
            if key_column > table.width() {
                return Err(domain(
                    context,
                    name,
                    &format!(
                        "la tabla `{table_id}` tiene {} columnas y la clave se busco en la {key_column}",
                        table.width()
                    ),
                ));
            }
            let key = args
                .first()
                .ok_or_else(|| domain(context, name, "falta la clave de busqueda"))?;
            let haystack = table.column(key_column);
            let position = match mode {
                SearchMode::Exact => exact_position(&haystack, key),
                SearchMode::Ascending => {
                    approximate_position(&haystack, key, &table_id, context, name)?
                }
                SearchMode::Descending => {
                    descending_position(&haystack, key, &table_id, context, name)?
                }
            };
            match position {
                // No encontrar una clave NO es un error del motor: es un dato
                // no aplicable. El metodo decide que hacer con ello.
                None => Ok(Value::NotApplicable),
                Some(row) => Ok(table.cell(row, column).cloned().unwrap_or(Value::Missing)),
            }
        }
        // coincidir(clave, "tabla", columna, exacta)
        "coincidir" => {
            let table_id = table_name(args.get(1), context, name)?;
            let table = resolve_table(call, &table_id, context)?;
            let column = args.get(2).map_or(Ok(1), |_| {
                positive_index(args.get(2), context, name, "columna")
            })?;
            let mode = search_mode(args.get(3), context, name)?;
            let key = args
                .first()
                .ok_or_else(|| domain(context, name, "falta la clave de busqueda"))?;
            let values = table.column(column);
            let position = match mode {
                SearchMode::Exact => exact_position(&values, key),
                SearchMode::Ascending => {
                    approximate_position(&values, key, &table_id, context, name)?
                }
                SearchMode::Descending => {
                    descending_position(&values, key, &table_id, context, name)?
                }
            };
            match position {
                None => Ok(Value::NotApplicable),
                Some(row) => Ok(Value::Number(row as f64)),
            }
        }
        // indice("tabla", fila, columna)
        "indice" => {
            let table_id = table_name(args.first(), context, name)?;
            let table = resolve_table(call, &table_id, context)?;
            let row = positive_index(args.get(1), context, name, "fila")?;
            let column = positive_index(args.get(2), context, name, "columna")?;
            table.cell(row, column).cloned().ok_or_else(|| {
                domain(
                    context,
                    name,
                    &format!("la tabla `{table_id}` no tiene la celda ({row}, {column})"),
                )
            })
        }
        // columna("tabla", indice): la columna completa como serie, para
        // alimentar agregaciones (suma, promedio, desviacion...).
        "columna" => {
            let table_id = table_name(args.first(), context, name)?;
            let table = resolve_table(call, &table_id, context)?;
            let column = positive_index(args.get(1), context, name, "columna")?;
            if column > table.width() {
                return Err(domain(
                    context,
                    name,
                    &format!(
                        "la tabla `{table_id}` tiene {} columnas y se pidio la {column}",
                        table.width()
                    ),
                ));
            }
            Ok(Value::Array(
                table.column(column).into_iter().cloned().collect(),
            ))
        }
        other => Err(domain(context, other, "funcion de tabla no reconocida")),
    }
}

// ---------------------------------------------------------------------------
// Agregacion condicional, texto y presentacion
// ---------------------------------------------------------------------------

/// `contar_si(serie, criterio)`: cuenta los valores iguales al criterio.
///
/// A diferencia de Excel, **no** admite criterios en texto como `">=5"`: esa
/// sintaxis es un mini lenguaje dentro de una cadena, justo lo que el DSL
/// evita. Una condicion se expresa con operadores del lenguaje.
fn contar_si(args: &[Value], context: &str) -> Result<Value, EvaluationError> {
    let (Some(series), Some(criterion)) = (args.first(), args.get(1)) else {
        return Err(domain(
            context,
            "contar_si",
            "se esperaban la serie y el criterio",
        ));
    };
    if let Value::Text(text) = criterion
        && text.starts_with(['>', '<', '=', '!'])
    {
        return Err(domain(
            context,
            "contar_si",
            "los criterios en texto como \">=5\" no estan soportados; \
             exprese la condicion con los operadores del lenguaje",
        ));
    }
    let items: Vec<&Value> = match series {
        Value::Array(values) => values.iter().collect(),
        single => vec![single],
    };
    let matches = items
        .iter()
        .filter(|value| compare(value, criterion) == Some(std::cmp::Ordering::Equal))
        .count();
    Ok(Value::Number(matches as f64))
}

/// Une varios valores en un texto.
fn concatenar(args: &[Value]) -> String {
    args.iter()
        .map(|value| match value {
            Value::Text(text) => text.clone(),
            Value::Missing | Value::NotApplicable => String::new(),
            other => other.to_string(),
        })
        .collect()
}

/// `texto_fijo(numero, decimales)`: devuelve **texto**, no un numero.
///
/// Equivale a `FIXED` de Excel. Es presentacion: el valor crudo se conserva
/// aparte y es el autoritativo.
fn texto_fijo(args: &[Value], context: &str) -> Result<Value, EvaluationError> {
    let value =
        args.first()
            .and_then(Value::as_number)
            .ok_or_else(|| EvaluationError::TypeMismatch {
                context: context.to_owned(),
                expected: "numero para `texto_fijo`".to_owned(),
                received: args.first().map_or("ausente", Value::type_name).to_owned(),
            })?;
    let places = args
        .get(1)
        .and_then(Value::as_number)
        .ok_or_else(|| domain(context, "texto_fijo", "falta el numero de decimales"))?;
    if places.fract() != 0.0 || !(0.0..=15.0).contains(&places) {
        return Err(domain(
            context,
            "texto_fijo",
            "los decimales deben ser un entero entre 0 y 15",
        ));
    }
    Ok(Value::Text(format!("{value:.*}", places as usize)))
}

/// Posicion de un texto dentro de otro, base 1. Devuelve 0 si no aparece.
///
/// Excel devuelve `#VALUE!` cuando no encuentra el texto; aqui se devuelve 0,
/// que es un valor comprobable sin recurrir a captura de errores.
fn buscar_texto(args: &[Value], context: &str) -> Result<Value, EvaluationError> {
    let (Some(Value::Text(needle)), Some(Value::Text(haystack))) = (args.first(), args.get(1))
    else {
        return Err(EvaluationError::TypeMismatch {
            context: context.to_owned(),
            expected: "buscar_texto(texto_buscado, donde_buscar)".to_owned(),
            received: args
                .iter()
                .map(Value::type_name)
                .collect::<Vec<_>>()
                .join(", "),
        });
    };
    let start = match args.get(2) {
        None => 0usize,
        Some(value) => {
            let position = value.as_number().unwrap_or(1.0);
            if position < 1.0 {
                return Err(domain(
                    context,
                    "buscar_texto",
                    "la posicion inicial empieza en 1",
                ));
            }
            (position as usize) - 1
        }
    };
    let lower_haystack = haystack.to_lowercase();
    let lower_needle = needle.to_lowercase();
    let found = lower_haystack
        .get(start..)
        .and_then(|slice| slice.find(&lower_needle))
        .map_or(0, |position| position + start + 1);
    Ok(Value::Number(found as f64))
}

/// `excluir(serie, valor)`: la serie sin los elementos iguales al valor.
///
/// Es la traduccion fiel del patron de Excel `IF(rango<>0, rango)` dentro de
/// una agregacion: filtra los ceros antes de agregar. Los huecos (`ausente`)
/// se conservan tal cual, porque las agregaciones ya saben omitirlos sin
/// contarlos como cero.
fn excluir(args: &[Value], context: &str) -> Result<Value, EvaluationError> {
    let (Some(series), Some(criterion)) = (args.first(), args.get(1)) else {
        return Err(domain(
            context,
            "excluir",
            "se esperaban la serie y el valor",
        ));
    };
    let items: Vec<Value> = match series {
        Value::Array(values) => values.clone(),
        single => vec![single.clone()],
    };
    let kept: Vec<Value> = items
        .into_iter()
        .filter(|value| compare(value, criterion) != Some(std::cmp::Ordering::Equal))
        .collect();
    Ok(Value::Array(kept))
}

/// `elemento(serie, indice)`: el elemento i-esimo, con indice en base 1.
///
/// Es la traduccion de las referencias absolutas a una fila concreta dentro
/// de un bloque, como `$G$51` (la primera posicion de la excentricidad).
fn elemento(args: &[Value], context: &str) -> Result<Value, EvaluationError> {
    let Some(series) = args.first() else {
        return Err(domain(context, "elemento", "falta la serie"));
    };
    let index = positive_index(args.get(1), context, "elemento", "indice")?;
    let items: Vec<&Value> = match series {
        Value::Array(values) => values.iter().collect(),
        single => vec![single],
    };
    items.get(index - 1).map(|v| (*v).clone()).ok_or_else(|| {
        domain(
            context,
            "elemento",
            &format!(
                "la serie tiene {} elementos y se pidio el {index}",
                items.len()
            ),
        )
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use proptest::prelude::*;

    fn call(name: &str, args: &[Value]) -> Result<Value, EvaluationError> {
        let tables = calculation_core::table::TableSet::default();
        StandardFunctions.call(name, args, &CallContext::new("prueba", &tables))
    }

    fn numbers(values: &[f64]) -> Vec<Value> {
        values.iter().map(|v| Value::Number(*v)).collect()
    }

    #[test]
    fn elegir_selects_the_nth_option_one_based() {
        let args = vec![
            Value::Number(2.0),
            Value::Text("a".into()),
            Value::Text("b".into()),
            Value::Text("c".into()),
        ];
        assert_eq!(call("elegir", &args), Ok(Value::Text("b".into())));
        // El indice se trunca, como en Excel.
        let fractional = vec![Value::Number(2.9), Value::Number(10.0), Value::Number(20.0)];
        assert_eq!(call("elegir", &fractional), Ok(Value::Number(20.0)));
        // Fuera de rango: error de dominio capturable con `si_error`.
        let out = vec![Value::Number(4.0), Value::Number(1.0)];
        assert!(call("elegir", &out).is_err());
    }

    #[test]
    fn buscar_serie_finds_by_exact_key_over_parallel_series() {
        let keys = Value::Array(vec![
            Value::Text("P-001".into()),
            Value::Text("P-002".into()),
            Value::Text("P-003".into()),
        ]);
        let values = Value::Array(vec![
            Value::Number(100.0),
            Value::Number(200.0),
            Value::Number(500.0),
        ]);
        assert_eq!(
            call(
                "buscar_serie",
                &[Value::Text("P-002".into()), keys.clone(), values.clone()]
            ),
            Ok(Value::Number(200.0))
        );
        // Clave inexistente: no aplicable, igual que `buscar_v`.
        assert_eq!(
            call(
                "buscar_serie",
                &[Value::Text("P-999".into()), keys.clone(), values.clone()]
            ),
            Ok(Value::NotApplicable)
        );
        // Series de distinta longitud: error de dominio.
        let short = Value::Array(vec![Value::Number(1.0)]);
        assert!(call("buscar_serie", &[Value::Text("P-001".into()), keys, short]).is_err());
    }

    #[test]
    fn aggregations_ignore_text_inside_series_like_excel_ranges() {
        // Una columna calculada puede producir "" (texto) en filas sin dato:
        // SUM/COUNT de Excel las ignoran dentro de un rango.
        let serie = Value::Array(vec![
            Value::Number(100.0),
            Value::Text(String::new()),
            Value::Number(200.0),
            Value::Missing,
        ]);
        assert_eq!(
            call("suma", std::slice::from_ref(&serie)),
            Ok(Value::Number(300.0))
        );
        assert_eq!(
            call("cuenta", std::slice::from_ref(&serie)),
            Ok(Value::Number(2.0))
        );
        assert_eq!(call("promedio", &[serie]), Ok(Value::Number(150.0)));
        // Fuera de una serie el texto sigue siendo un error de tipos.
        assert!(call("suma", &[Value::Text("x".into())]).is_err());
    }

    #[test]
    fn basic_statistics() {
        assert_eq!(
            call("promedio", &numbers(&[1.0, 2.0, 3.0])),
            Ok(Value::Number(2.0))
        );
        assert_eq!(
            call("suma", &numbers(&[1.0, 2.0, 3.0])),
            Ok(Value::Number(6.0))
        );
        assert_eq!(
            call("cuenta", &numbers(&[1.0, 2.0])),
            Ok(Value::Number(2.0))
        );
        assert_eq!(
            call("minimo", &numbers(&[3.0, -1.0, 2.0])),
            Ok(Value::Number(-1.0))
        );
        assert_eq!(
            call("maximo", &numbers(&[3.0, -1.0, 2.0])),
            Ok(Value::Number(3.0))
        );
    }

    #[test]
    fn sample_and_population_standard_deviation() {
        let series = numbers(&[2.0, 4.0, 4.0, 4.0, 5.0, 5.0, 7.0, 9.0]);
        // Poblacional: sigma = 2 exacto para esta serie clasica.
        assert_eq!(
            call("desv_est_poblacional", &series),
            Ok(Value::Number(2.0))
        );
        let sample_value = call("desv_est_muestral", &series).and_then(|v| {
            v.as_number().ok_or(EvaluationError::ExecutionLimit {
                detail: String::new(),
            })
        });
        let expected = (32.0f64 / 7.0).sqrt();
        assert!(sample_value.is_ok_and(|m| (m - expected).abs() < 1e-12));
    }

    #[test]
    fn sample_deviation_requires_at_least_two_values() {
        assert!(matches!(
            call("desv_est_muestral", &numbers(&[1.0])),
            Err(EvaluationError::DomainError { .. })
        ));
    }

    #[test]
    fn accepts_series_and_skips_gaps_without_counting_them_as_zero() {
        let series = Value::Array(vec![Value::Number(2.0), Value::Missing, Value::Number(4.0)]);
        assert_eq!(
            call("promedio", std::slice::from_ref(&series)),
            Ok(Value::Number(3.0))
        );
        assert_eq!(call("cuenta", &[series]), Ok(Value::Number(2.0)));
    }

    #[test]
    fn invalid_domains_produce_an_error() {
        assert!(matches!(
            call("raiz", &numbers(&[-1.0])),
            Err(EvaluationError::DomainError { .. })
        ));
        assert!(matches!(
            call("ln", &numbers(&[0.0])),
            Err(EvaluationError::DomainError { .. })
        ));
        assert!(matches!(
            call("potencia", &numbers(&[0.0, -1.0])),
            Err(EvaluationError::DivisionByZero { .. })
        ));
    }

    #[test]
    fn rounding_modes_are_explicit() {
        assert_eq!(
            call("redondear", &numbers(&[2.5, 0.0])),
            Ok(Value::Number(3.0))
        );
        assert_eq!(
            call("redondear_par", &numbers(&[2.5, 0.0])),
            Ok(Value::Number(2.0))
        );
        assert_eq!(
            call("truncar", &numbers(&[2.99, 1.0])),
            Ok(Value::Number(2.9))
        );
    }

    #[test]
    fn converts_compatible_units_and_rejects_incompatible_ones() {
        let args = vec![
            Value::Number(1500.0),
            Value::Text("g".into()),
            Value::Text("kg".into()),
        ];
        assert_eq!(call("convertir", &args), Ok(Value::Number(1.5)));

        let bad = vec![
            Value::Number(1.0),
            Value::Text("kg".into()),
            Value::Text("m".into()),
        ];
        assert!(matches!(
            call("convertir", &bad),
            Err(EvaluationError::UnitConversion { .. })
        ));
    }

    #[test]
    fn absent_values_propagate() {
        assert_eq!(call("abs", &[Value::Missing]), Ok(Value::Missing));
        assert_eq!(
            call("promedio", &[Value::NotApplicable]),
            Ok(Value::NotApplicable)
        );
        assert_eq!(
            call("es_ausente", &[Value::Missing]),
            Ok(Value::Boolean(true))
        );
        assert_eq!(
            call("es_ausente", &[Value::Number(0.0)]),
            Ok(Value::Boolean(false))
        );
    }

    proptest! {
        /// El promedio siempre queda entre el minimo y el maximo de la serie.
        #[test]
        fn the_mean_is_bounded(values in proptest::collection::vec(-1e9f64..1e9, 1..32)) {
            let args = numbers(&values);
            let mean = call("promedio", &args).ok().and_then(|v| v.as_number());
            let min = values.iter().copied().fold(f64::INFINITY, f64::min);
            let max = values.iter().copied().fold(f64::NEG_INFINITY, f64::max);
            prop_assert!(mean.is_some_and(|m| m >= min - 1e-6 && m <= max + 1e-6));
        }

        /// Ninguna llamada del catalogo debe entrar en panico.
        #[test]
        fn the_catalog_never_panics(value in -1e12f64..1e12) {
            for signature in StandardFunctions.catalog() {
                let args = vec![Value::Number(value); signature.min_args];
                let tables = calculation_core::table::TableSet::default();
                let _ = StandardFunctions.call(
                    signature.name,
                    &args,
                    &CallContext::new("prueba", &tables),
                );
            }
        }
    }
}
