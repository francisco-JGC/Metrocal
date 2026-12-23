//! Catalogo de funciones autorizadas.
//!
//! El evaluador solo puede invocar funciones publicadas por una
//! implementacion de [`FunctionRegistry`]. No existe forma de registrar
//! funciones en tiempo de ejecucion desde datos del usuario.

use crate::error::EvaluationError;
use crate::table::TableSet;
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

/// Contexto de una llamada a funcion.
///
/// Lleva lo que una funcion puede necesitar mas alla de sus argumentos: la
/// variable en curso, para los mensajes de error, y las tablas de referencia
/// de la version del metodo, que son datos, no estado global.
#[derive(Debug, Clone, Copy)]
pub struct CallContext<'a> {
    /// Variable que se esta calculando.
    pub variable: &'a str,
    /// Tablas de referencia disponibles.
    pub tables: &'a TableSet,
}

impl<'a> CallContext<'a> {
    /// Construye el contexto.
    #[must_use]
    pub const fn new(variable: &'a str, tables: &'a TableSet) -> Self {
        Self { variable, tables }
    }
}

/// Catalogo consultable por el validador y el evaluador.
pub trait FunctionRegistry: Send + Sync {
    /// Devuelve la firma de una funcion, si esta autorizada.
    fn signature(&self, name: &str) -> Option<&FunctionSignature>;

    /// Ejecuta una funcion con los argumentos ya evaluados.
    ///
    /// Las formas perezosas (`si`, `si_error`) **no** llegan aqui: las
    /// resuelve el evaluador antes de evaluar los argumentos.
    fn call(
        &self,
        name: &str,
        args: &[Value],
        context: &CallContext<'_>,
    ) -> Result<Value, EvaluationError>;

    /// Catalogo completo, para el editor de formulas y la documentacion.
    fn catalog(&self) -> Vec<FunctionSignature>;

    /// Identificador de version del catalogo, registrado en cada ejecucion.
    fn version(&self) -> &str;
}
