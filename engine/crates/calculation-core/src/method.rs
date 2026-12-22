//! Definicion versionada de un metodo de calibracion.
//!
//! Un metodo se describe con **datos**, no con codigo. El motor no contiene
//! logica especifica de ningun metodo: recibe esta definicion, la valida y la
//! ejecuta.

use serde::{Deserialize, Serialize};

use crate::policy::NumericPolicy;
use crate::value::Value;

/// Papel de una variable dentro del metodo.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum VariableRole {
    /// Dato capturado en campo o proveniente de otro modulo.
    Input,
    /// Constante declarada en la version del metodo.
    Constant,
    /// Valor calculado que no se publica directamente.
    Intermediate,
    /// Valor calculado que se publica en el certificado.
    Result,
}

impl VariableRole {
    /// Indica si el valor proviene de una formula.
    #[must_use]
    pub const fn is_derived(self) -> bool {
        matches!(self, Self::Intermediate | Self::Result)
    }
}

/// Tipo declarado de una variable.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum DataType {
    /// Numero real.
    Number,
    /// Texto.
    Text,
    /// Booleano.
    Boolean,
    /// Serie de numeros (repeticiones de una medicion).
    NumberArray,
}

/// Procedencia documental de la variable.
///
/// Se conserva **solo como evidencia** de la ingenieria inversa. El motor
/// jamas resuelve una formula a traves de estos campos.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Provenance {
    /// Nombre de la hoja de calculo de origen.
    pub sheet: String,
    /// Celda o rango de origen, por ejemplo `B23`.
    pub cell: String,
    /// Observacion del analista.
    #[serde(default)]
    pub note: Option<String>,
}

/// Declaracion de una variable del metodo.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct VariableDef {
    /// Identificador semantico unico dentro del metodo.
    pub name: String,
    /// Papel dentro del calculo.
    pub role: VariableRole,
    /// Tipo declarado.
    pub data_type: DataType,
    /// Unidad del catalogo autorizado. `None` para magnitudes sin unidad.
    #[serde(default)]
    pub unit: Option<String>,
    /// Expresion del DSL. Obligatoria para variables derivadas.
    #[serde(default)]
    pub formula: Option<String>,
    /// Valor fijo. Obligatorio para constantes.
    #[serde(default)]
    pub constant_value: Option<Value>,
    /// Si la entrada es obligatoria. Solo aplica a `Input`.
    #[serde(default = "default_true")]
    pub required: bool,
    /// Politica numerica especifica. Si falta, se usa la del metodo.
    #[serde(default)]
    pub policy: Option<NumericPolicy>,
    /// Evidencia de procedencia documental.
    #[serde(default)]
    pub provenance: Option<Provenance>,
    /// Descripcion legible para el configurador y la traza.
    #[serde(default)]
    pub description: Option<String>,
}

const fn default_true() -> bool {
    true
}

/// Definicion completa de una version de metodo.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct MethodDefinition {
    /// Codigo del metodo, por ejemplo `NI-MCIT-B-01`.
    pub method_code: String,
    /// Identificador de la version del metodo (inmutable una vez aprobada).
    pub version_id: String,
    /// Politica numerica por omision.
    #[serde(default)]
    pub policy: NumericPolicy,
    /// Variables declaradas, en orden de declaracion.
    pub variables: Vec<VariableDef>,
}
