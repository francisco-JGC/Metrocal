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
use calculation_core::registry::{FunctionRegistry, FunctionSignature};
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
        min_args: 2,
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
];

/// Catalogo estandar del motor.
#[derive(Debug, Default, Clone, Copy)]
pub struct StandardFunctions;

impl FunctionRegistry for StandardFunctions {
    fn signature(&self, name: &str) -> Option<&FunctionSignature> {
        SIGNATURES.iter().find(|s| s.name == name)
    }

    fn call(&self, name: &str, args: &[Value], context: &str) -> Result<Value, EvaluationError> {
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
    let series = flatten_numbers(name, args, context)?;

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

#[cfg(test)]
mod tests {
    use super::*;
    use proptest::prelude::*;

    fn call(name: &str, args: &[Value]) -> Result<Value, EvaluationError> {
        StandardFunctions.call(name, args, "prueba")
    }

    fn numbers(values: &[f64]) -> Vec<Value> {
        values.iter().map(|v| Value::Number(*v)).collect()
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
                let _ = StandardFunctions.call(signature.name, &args, "prueba");
            }
        }
    }
}
