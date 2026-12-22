//! Valores manipulados por el motor.
//!
//! El sistema distingue de forma estricta cuatro situaciones que NO deben
//! confundirse (ver `docs/metrology/NUMERICAL_PRECISION.md`):
//!
//! | Situacion                | Representacion                        |
//! |--------------------------|---------------------------------------|
//! | Valor cero medido        | `Value::Number(0.0)`                  |
//! | Dato ausente             | `Value::Missing`                      |
//! | Operacion no aplicable   | `Value::NotApplicable`                |
//! | Error matematico         | `Err(EvaluationError)`, nunca un valor |

use std::fmt;

use serde::{Deserialize, Serialize};

/// Valor de una variable o de un resultado intermedio.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(tag = "kind", content = "value", rename_all = "snake_case")]
pub enum Value {
    /// Numero en IEEE 754 binary64. Siempre finito: `NaN` e `Inf` son errores.
    Number(f64),
    /// Cadena de texto (etiquetas, claves de busqueda en tablas).
    Text(String),
    /// Valor logico.
    Boolean(bool),
    /// Serie de valores, por ejemplo las repeticiones de una medicion.
    Array(Vec<Value>),
    /// El dato no fue capturado. NO equivale a cero.
    Missing,
    /// La operacion no aplica para este caso. NO equivale a cero ni a ausente.
    NotApplicable,
}

impl Value {
    /// Construye un numero rechazando valores no finitos.
    #[must_use]
    pub fn number(value: f64) -> Option<Self> {
        value.is_finite().then_some(Self::Number(value))
    }

    /// Nombre del tipo, usado en mensajes de error y en la traza.
    #[must_use]
    pub const fn type_name(&self) -> &'static str {
        match self {
            Self::Number(_) => "numero",
            Self::Text(_) => "texto",
            Self::Boolean(_) => "booleano",
            Self::Array(_) => "serie",
            Self::Missing => "ausente",
            Self::NotApplicable => "no_aplicable",
        }
    }

    /// Indica si el valor interrumpe el calculo propagandose sin ser un error.
    #[must_use]
    pub const fn is_absent(&self) -> bool {
        matches!(self, Self::Missing | Self::NotApplicable)
    }

    /// Devuelve el numero contenido, si lo hay.
    #[must_use]
    pub const fn as_number(&self) -> Option<f64> {
        match self {
            Self::Number(n) => Some(*n),
            _ => None,
        }
    }

    /// Devuelve el booleano contenido, si lo hay.
    #[must_use]
    pub const fn as_boolean(&self) -> Option<bool> {
        match self {
            Self::Boolean(b) => Some(*b),
            _ => None,
        }
    }

    /// Devuelve la serie contenida, si la hay.
    #[must_use]
    pub fn as_array(&self) -> Option<&[Value]> {
        match self {
            Self::Array(items) => Some(items),
            _ => None,
        }
    }
}

impl fmt::Display for Value {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::Number(n) => write!(f, "{n}"),
            Self::Text(t) => write!(f, "\"{t}\""),
            Self::Boolean(b) => write!(f, "{b}"),
            Self::Array(items) => {
                let rendered: Vec<String> = items.iter().map(ToString::to_string).collect();
                write!(f, "[{}]", rendered.join(", "))
            }
            Self::Missing => f.write_str("ausente"),
            Self::NotApplicable => f.write_str("no_aplicable"),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn zero_missing_and_not_applicable_are_distinct() {
        assert_ne!(Value::Number(0.0), Value::Missing);
        assert_ne!(Value::Missing, Value::NotApplicable);
        assert!(!Value::Number(0.0).is_absent());
        assert!(Value::Missing.is_absent());
        assert!(Value::NotApplicable.is_absent());
    }

    #[test]
    fn non_finite_numbers_cannot_be_built() {
        assert_eq!(Value::number(f64::NAN), None);
        assert_eq!(Value::number(f64::INFINITY), None);
        assert_eq!(Value::number(0.0), Some(Value::Number(0.0)));
    }
}
