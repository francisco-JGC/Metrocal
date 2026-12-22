//! Traza de ejecucion auditable.
//!
//! Un auditor debe poder seleccionar un resultado y reconstruir como se
//! obtuvo **sin leer el codigo fuente**. Por cada paso se registra:
//! identificador de operacion, formula ejecutada, variables utilizadas,
//! sustitucion de valores, dependencias, resultado sin formatear, resultado
//! formateado, unidad, politica de precision, advertencias y las versiones de
//! metodo, motor y catalogo de funciones.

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

use calculation_core::error::Warning;
use calculation_core::eval::{ExecutionObserver, StepObservation};
use calculation_core::method::VariableRole;
use calculation_core::value::Value;
use serde::{Deserialize, Serialize};

/// Entrada de traza correspondiente a un paso de calculo.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct TraceEntry {
    /// Posicion en el orden de ejecucion, base 0.
    pub sequence: usize,
    /// Identificador estable de la operacion dentro de la ejecucion.
    pub operation_id: String,
    /// Variable calculada.
    pub variable: String,
    /// Papel de la variable.
    pub role: VariableRole,
    /// Formula tal como fue escrita, si la variable es derivada.
    pub expression: Option<String>,
    /// Misma formula con los valores de las dependencias sustituidos.
    pub substituted: Option<String>,
    /// Dependencias y sus valores, en el orden utilizado.
    pub inputs: Vec<TraceInput>,
    /// Resultado sin formatear.
    pub raw_value: Value,
    /// Resultado tras aplicar la politica de publicacion.
    pub formatted_value: Value,
    /// Unidad declarada.
    pub unit: Option<String>,
    /// Identificador de la politica de precision aplicada.
    pub policy_id: String,
}

/// Dependencia utilizada por un paso.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct TraceInput {
    /// Identificador de la variable.
    pub variable: String,
    /// Valor utilizado.
    pub value: Value,
}

/// Documento completo de traza de una ejecucion.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct CalculationTrace {
    /// Codigo del metodo ejecutado.
    pub method_code: String,
    /// Version del metodo.
    pub method_version_id: String,
    /// Version del motor.
    pub engine_version: String,
    /// Version del catalogo de funciones.
    pub functions_version: String,
    /// Pasos ejecutados, en orden.
    pub entries: Vec<TraceEntry>,
    /// Advertencias emitidas durante la ejecucion.
    pub warnings: Vec<Warning>,
}

/// Constructor de trazas conectable al evaluador del nucleo.
#[derive(Debug, Clone)]
pub struct TraceRecorder {
    trace: CalculationTrace,
}

impl TraceRecorder {
    /// Crea un grabador para una ejecucion concreta.
    #[must_use]
    pub fn new(
        method_code: impl Into<String>,
        method_version_id: impl Into<String>,
        engine_version: impl Into<String>,
        functions_version: impl Into<String>,
    ) -> Self {
        Self {
            trace: CalculationTrace {
                method_code: method_code.into(),
                method_version_id: method_version_id.into(),
                engine_version: engine_version.into(),
                functions_version: functions_version.into(),
                entries: Vec::new(),
                warnings: Vec::new(),
            },
        }
    }

    /// Devuelve la traza acumulada.
    #[must_use]
    pub fn finish(self) -> CalculationTrace {
        self.trace
    }

    /// Traza acumulada hasta el momento.
    #[must_use]
    pub const fn trace(&self) -> &CalculationTrace {
        &self.trace
    }
}

impl ExecutionObserver for TraceRecorder {
    fn on_step(&mut self, observation: &StepObservation<'_>) {
        let inputs: Vec<TraceInput> = observation
            .inputs
            .iter()
            .map(|(variable, value)| TraceInput {
                variable: variable.clone(),
                value: value.clone(),
            })
            .collect();

        let substituted = observation
            .source
            .map(|source| substitute(source, observation.inputs));

        self.trace.entries.push(TraceEntry {
            sequence: observation.index,
            operation_id: format!("{:04}-{}", observation.index, observation.variable),
            variable: observation.variable.to_owned(),
            role: observation.role,
            expression: observation.source.map(ToOwned::to_owned),
            substituted,
            inputs,
            raw_value: observation.raw.clone(),
            formatted_value: observation.formatted.clone(),
            unit: observation.unit.map(ToOwned::to_owned),
            policy_id: observation.policy_id.to_owned(),
        });
    }

    fn on_warning(&mut self, warning: &Warning) {
        self.trace.warnings.push(warning.clone());
    }
}

/// Sustituye los identificadores de la formula por los valores utilizados.
///
/// Es una ayuda de lectura para el auditor; el valor autoritativo siempre es
/// `raw_value`. La sustitucion respeta los limites de palabra para no alterar
/// identificadores que contengan a otro como prefijo.
#[must_use]
pub fn substitute(source: &str, inputs: &[(String, Value)]) -> String {
    let mut ordered: Vec<&(String, Value)> = inputs.iter().collect();
    // Se sustituyen primero los nombres mas largos para evitar coincidencias
    // parciales entre identificadores con prefijo comun.
    ordered.sort_by_key(|(name, _)| std::cmp::Reverse(name.len()));

    let mut result = source.to_owned();
    for (name, value) in ordered {
        result = replace_identifier(&result, name, &value.to_string());
    }
    result
}

fn replace_identifier(haystack: &str, identifier: &str, replacement: &str) -> String {
    if identifier.is_empty() {
        return haystack.to_owned();
    }
    let chars: Vec<char> = haystack.chars().collect();
    let needle: Vec<char> = identifier.chars().collect();
    let mut out = String::with_capacity(haystack.len());
    let mut i = 0usize;

    while i < chars.len() {
        let matches_here = chars
            .get(i..i + needle.len())
            .is_some_and(|window| window == needle.as_slice());

        let left_ok = i == 0
            || chars
                .get(i - 1)
                .is_none_or(|c| !(c.is_alphanumeric() || *c == '_'));
        let right_ok = chars
            .get(i + needle.len())
            .is_none_or(|c| !(c.is_alphanumeric() || *c == '_'));

        if matches_here && left_ok && right_ok {
            out.push_str(replacement);
            i += needle.len();
        } else if let Some(c) = chars.get(i) {
            out.push(*c);
            i += 1;
        } else {
            break;
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;
    use calculation_core::value::Value;

    #[test]
    fn substitutes_whole_identifiers() {
        let inputs = vec![
            ("lectura".to_owned(), Value::Number(10.5)),
            ("lectura_patron".to_owned(), Value::Number(10.0)),
        ];
        assert_eq!(substitute("lectura - lectura_patron", &inputs), "10.5 - 10");
    }

    #[test]
    fn does_not_substitute_partial_matches() {
        let inputs = vec![("a".to_owned(), Value::Number(1.0))];
        assert_eq!(substitute("abc + a", &inputs), "abc + 1");
    }

    #[test]
    fn distinguishes_missing_from_zero_in_the_substitution() {
        let inputs = vec![
            ("x".to_owned(), Value::Missing),
            ("y".to_owned(), Value::Number(0.0)),
        ];
        assert_eq!(substitute("x + y", &inputs), "ausente + 0");
    }
}
