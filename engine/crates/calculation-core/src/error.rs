//! Errores del motor. Un error nunca se convierte silenciosamente en un valor.

use calculation_dsl::ParseError;
use calculation_units::UnitError;
use serde::{Deserialize, Serialize};
use thiserror::Error;

/// Error en la **definicion** de un metodo: se detecta antes de ejecutar.
#[derive(Debug, Clone, PartialEq, Eq, Error, Serialize)]
#[serde(tag = "code", rename_all = "snake_case")]
pub enum DefinitionError {
    /// El identificador de una variable no es admisible.
    #[error("variable `{name}`: {reason}")]
    InvalidIdentifier {
        /// Identificador rechazado.
        name: String,
        /// Motivo.
        reason: String,
    },
    /// Hay dos variables con el mismo identificador.
    #[error("variable duplicada: `{name}`")]
    DuplicateVariable {
        /// Identificador repetido.
        name: String,
    },
    /// Una formula no pudo analizarse.
    #[error("variable `{name}`: expresion invalida: {reason}")]
    InvalidExpression {
        /// Variable afectada.
        name: String,
        /// Detalle del analisis sintactico.
        reason: String,
    },
    /// Una formula referencia una variable que no existe.
    #[error("variable `{name}`: referencia no resuelta a `{missing}`")]
    UnresolvedReference {
        /// Variable que contiene la referencia.
        name: String,
        /// Identificador no encontrado.
        missing: String,
    },
    /// Una formula invoca una funcion fuera del catalogo autorizado.
    #[error("variable `{name}`: funcion no autorizada `{function}`")]
    UnknownFunction {
        /// Variable que contiene la llamada.
        name: String,
        /// Nombre de la funcion.
        function: String,
    },
    /// Una funcion se invoca con un numero de argumentos invalido.
    #[error(
        "variable `{name}`: la funcion `{function}` espera {expected} argumentos, recibio {received}"
    )]
    ArityMismatch {
        /// Variable que contiene la llamada.
        name: String,
        /// Nombre de la funcion.
        function: String,
        /// Aridad esperada, en texto (puede ser un rango).
        expected: String,
        /// Argumentos recibidos.
        received: usize,
    },
    /// Existe un ciclo de dependencias entre variables.
    #[error("dependencia circular: {}", path.join(" -> "))]
    CircularDependency {
        /// Ciclo detectado, en orden.
        path: Vec<String>,
    },
    /// Una variable de entrada declara una formula, o una derivada no la declara.
    #[error("variable `{name}`: {reason}")]
    InconsistentDeclaration {
        /// Variable afectada.
        name: String,
        /// Motivo.
        reason: String,
    },
    /// Unidad desconocida o incompatible en la definicion.
    #[error("variable `{name}`: {reason}")]
    InvalidUnit {
        /// Variable afectada.
        name: String,
        /// Motivo.
        reason: String,
    },
}

impl DefinitionError {
    /// Construye el error de expresion a partir de un fallo del analizador.
    #[must_use]
    pub fn from_parse(name: &str, error: &ParseError) -> Self {
        Self::InvalidExpression {
            name: name.to_owned(),
            reason: error.to_string(),
        }
    }

    /// Construye el error de unidad a partir de un fallo del catalogo.
    #[must_use]
    pub fn from_unit(name: &str, error: &UnitError) -> Self {
        Self::InvalidUnit {
            name: name.to_owned(),
            reason: error.to_string(),
        }
    }
}

/// Error ocurrido durante la **ejecucion** de un calculo.
#[derive(Debug, Clone, PartialEq, Error, Serialize)]
#[serde(tag = "code", rename_all = "snake_case")]
pub enum EvaluationError {
    /// Falta el valor de una variable de entrada obligatoria.
    #[error("falta la entrada obligatoria `{name}`")]
    MissingInput {
        /// Variable requerida.
        name: String,
    },
    /// Se esperaba un tipo distinto.
    #[error("en `{context}`: se esperaba {expected}, se recibio {received}")]
    TypeMismatch {
        /// Variable u operacion donde ocurrio.
        context: String,
        /// Tipo esperado.
        expected: String,
        /// Tipo recibido.
        received: String,
    },
    /// Division por cero. No se sustituye por cero ni por infinito.
    #[error("en `{context}`: division por cero")]
    DivisionByZero {
        /// Variable u operacion donde ocurrio.
        context: String,
    },
    /// El resultado no es finito (desbordamiento o indeterminacion).
    #[error("en `{context}`: resultado no finito ({reason})")]
    NonFiniteResult {
        /// Variable u operacion donde ocurrio.
        context: String,
        /// Detalle: overflow, underflow, indeterminado.
        reason: String,
    },
    /// Argumento fuera del dominio de la funcion.
    #[error("en `{context}`: argumento fuera de dominio para `{function}`: {detail}")]
    DomainError {
        /// Variable u operacion donde ocurrio.
        context: String,
        /// Funcion invocada.
        function: String,
        /// Detalle.
        detail: String,
    },
    /// Conversion de unidades invalida en tiempo de ejecucion.
    #[error("en `{context}`: {reason}")]
    UnitConversion {
        /// Variable u operacion donde ocurrio.
        context: String,
        /// Motivo.
        reason: String,
    },
    /// Se supero un limite de ejecucion.
    #[error("limite de ejecucion excedido: {detail}")]
    ExecutionLimit {
        /// Limite alcanzado.
        detail: String,
    },
    /// Un valor requerido resulto ausente o no aplicable donde no se admite.
    #[error("en `{context}`: el valor es {state} y la operacion no lo admite")]
    AbsentValue {
        /// Variable u operacion donde ocurrio.
        context: String,
        /// `ausente` o `no_aplicable`.
        state: String,
    },
}

/// Advertencia: no detiene el calculo pero debe quedar registrada.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Warning {
    /// Codigo estable, apto para agrupar y consultar.
    pub code: String,
    /// Variable u operacion afectada.
    pub context: String,
    /// Mensaje legible en espanol.
    pub message: String,
}

impl Warning {
    /// Construye una advertencia.
    #[must_use]
    pub fn new(
        code: impl Into<String>,
        context: impl Into<String>,
        message: impl Into<String>,
    ) -> Self {
        Self {
            code: code.into(),
            context: context.into(),
            message: message.into(),
        }
    }
}
