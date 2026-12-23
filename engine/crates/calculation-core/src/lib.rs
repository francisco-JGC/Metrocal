//! Nucleo matematico del motor de calculo de Metrocal.
//!
//! Este crate es **independiente de la infraestructura**: no conoce Axum,
//! Tokio, PostgreSQL ni ningun framework. Recibe una definicion de metodo y
//! un conjunto de entradas, y devuelve resultados, valores intermedios,
//! advertencias y observaciones de traza.
//!
//! Secuencia de procesamiento (ver `docs/architecture/CALCULATION_ENGINE.md`):
//!
//! 1. Validacion de la definicion del metodo ([`plan::CompiledMethod::compile`]).
//! 2. Validacion de entradas ([`eval::evaluate`]).
//! 3. Construccion del grafo de dependencias ([`graph::DependencyGraph`]).
//! 4. Deteccion de ciclos.
//! 5. Ordenamiento topologico determinista.
//! 6. Compilacion de expresiones a una representacion ejecutable.
//! 7. Ejecucion.
//! 8. Generacion de resultados intermedios.
//! 9. Validacion de resultados.
//! 10. Emision de la traza.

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

pub mod error;
pub mod eval;
pub mod graph;
pub mod method;
pub mod plan;
pub mod policy;
pub mod registry;
pub mod table;
pub mod value;

pub use error::{DefinitionError, EvaluationError, Warning};
pub use eval::{
    ExecutionLimits, ExecutionObserver, ExecutionOutcome, NullObserver, StepObservation, evaluate,
};
pub use graph::DependencyGraph;
pub use method::{DataType, MethodDefinition, Provenance, VariableDef, VariableRole};
pub use plan::{CompiledMethod, CompiledStep};
pub use policy::{Arithmetic, NumericPolicy, Precision, RoundingMode};
pub use registry::{CallContext, FunctionRegistry, FunctionSignature};
pub use table::{ReferenceTable, TableColumn, TableError, TableSet};
pub use value::Value;

/// Version del nucleo matematico, registrada en cada ejecucion.
pub const CORE_VERSION: &str = env!("CARGO_PKG_VERSION");
