//! Catalogo de funciones autorizadas.
//!
//! El evaluador solo puede invocar funciones publicadas por una
//! implementacion de [`FunctionRegistry`]. No existe forma de registrar
//! funciones en tiempo de ejecucion desde datos del usuario.

use crate::error::EvaluationError;
use crate::value::Value;

/// Firma declarada de una funcion del catalogo.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct FunctionSignature {
    /// Nombre invocable desde el DSL.
    pub name: &'static str,
    /// Numero minimo de argumentos.
    pub min_args: usize,
    /// Numero maximo de argumentos. `None` indica variadica.
    pub max_args: Option<usize>,
    /// Descripcion mostrada en el editor de formulas.
    pub description: &'static str,
}

impl FunctionSignature {
    /// Comprueba la aridad recibida.
    #[must_use]
    pub fn accepts(&self, received: usize) -> bool {
        received >= self.min_args && self.max_args.is_none_or(|max| received <= max)
    }

    /// Descripcion legible de la aridad esperada.
    #[must_use]
    pub fn arity_description(&self) -> String {
        match self.max_args {
            Some(max) if max == self.min_args => format!("{}", self.min_args),
            Some(max) => format!("entre {} y {max}", self.min_args),
            None => format!("{} o mas", self.min_args),
        }
    }
}

/// Catalogo consultable por el validador y el evaluador.
pub trait FunctionRegistry: Send + Sync {
    /// Devuelve la firma de una funcion, si esta autorizada.
    fn signature(&self, name: &str) -> Option<&FunctionSignature>;

    /// Ejecuta una funcion con los argumentos ya evaluados.
    ///
    /// `context` identifica la variable en curso y se usa en los errores.
    fn call(&self, name: &str, args: &[Value], context: &str) -> Result<Value, EvaluationError>;

    /// Catalogo completo, para el editor de formulas y la documentacion.
    fn catalog(&self) -> Vec<FunctionSignature>;

    /// Identificador de version del catalogo, registrado en cada ejecucion.
    fn version(&self) -> &str;
}
