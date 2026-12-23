//! Contratos de la interfaz interna entre la API de Go y el motor.
//!
//! Estos tipos son el reflejo en Rust de los JSON Schema publicados en
//! `packages/contracts/schemas/`. Cualquier cambio debe actualizar ambos.

use calculation_core::error::{DefinitionError, EvaluationError, Warning};
use calculation_core::method::MethodDefinition;
use calculation_core::value::Value;
use calculation_trace::CalculationTrace;
use indexmap::IndexMap;
use serde::{Deserialize, Serialize};

/// Solicitud de validacion de una definicion de metodo.
#[derive(Debug, Clone, Deserialize)]
pub struct ValidateRequest {
    /// Definicion a validar.
    pub method: MethodDefinition,
}

/// Resultado de la validacion.
#[derive(Debug, Clone, Serialize)]
pub struct ValidateResponse {
    /// `true` si la definicion puede publicarse.
    pub valid: bool,
    /// Errores encontrados. Vacio si `valid` es `true`.
    pub errors: Vec<DefinitionError>,
    /// Orden topologico calculado, cuando la definicion es valida.
    pub execution_order: Vec<String>,
    /// Entradas obligatorias detectadas.
    pub required_inputs: Vec<String>,
    /// Versiones que participaron en la validacion.
    pub versions: Versions,
}

/// Solicitud de ejecucion.
#[derive(Debug, Clone, Deserialize)]
pub struct EvaluateRequest {
    /// Definicion de la version del metodo a ejecutar.
    pub method: MethodDefinition,
    /// Valores de entrada, por identificador de variable.
    #[serde(default)]
    pub inputs: IndexMap<String, Value>,
    /// Identificador de correlacion propagado desde la API.
    #[serde(default)]
    pub correlation_id: Option<String>,
}

/// Respuesta de una ejecucion correcta.
#[derive(Debug, Clone, Serialize)]
pub struct EvaluateResponse {
    /// Resultados publicados, ya formateados.
    pub results: IndexMap<String, Value>,
    /// Todos los valores sin formatear, incluidos los intermedios.
    pub intermediate_values: IndexMap<String, Value>,
    /// Advertencias emitidas.
    pub warnings: Vec<Warning>,
    /// Variables cuyo valor depende de una regla pendiente de aprobacion.
    /// Sus resultados son **provisionales** y no pueden sustentar un
    /// certificado.
    pub provisional: Vec<String>,
    /// Traza completa de la ejecucion.
    pub trace: CalculationTrace,
    /// Nodos de expresion evaluados. Permite vigilar el costo.
    pub evaluated_nodes: usize,
    /// Versiones que participaron en la ejecucion.
    pub versions: Versions,
}

/// Versiones registradas en cada respuesta, para reproducibilidad.
#[derive(Debug, Clone, Serialize)]
pub struct Versions {
    /// Version del servicio del motor.
    pub engine: String,
    /// Version del nucleo matematico.
    pub core: String,
    /// Version del catalogo de funciones.
    pub functions: String,
}

/// Error devuelto por la interfaz interna, en formato `application/problem+json`.
#[derive(Debug, Clone, Serialize)]
pub struct ProblemDetails {
    /// Identificador del tipo de problema.
    #[serde(rename = "type")]
    pub kind: String,
    /// Titulo corto y estable.
    pub title: String,
    /// Codigo HTTP.
    pub status: u16,
    /// Detalle legible.
    pub detail: String,
    /// Identificador de correlacion, si la solicitud lo aporto.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub correlation_id: Option<String>,
    /// Errores de definicion, cuando aplica.
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub definition_errors: Vec<DefinitionError>,
    /// Error de evaluacion, cuando aplica.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub evaluation_error: Option<EvaluationError>,
}

/// Descripcion de una funcion del catalogo.
#[derive(Debug, Clone, Serialize)]
pub struct FunctionDescription {
    /// Nombre invocable.
    pub name: String,
    /// Minimo de argumentos.
    pub min_args: usize,
    /// Maximo de argumentos, si esta acotado.
    pub max_args: Option<usize>,
    /// Descripcion en espanol.
    pub description: String,
}

/// Estado de salud del servicio.
#[derive(Debug, Clone, Serialize)]
pub struct HealthResponse {
    /// `ok` cuando el servicio responde.
    pub status: &'static str,
    /// Nombre del servicio.
    pub service: &'static str,
    /// Versiones del motor.
    pub versions: Versions,
}
