//! Tablas de referencia versionadas.
//!
//! Son datos del metodo, no del codigo: catalogos de patrones, factores de
//! cobertura, densidades de materiales. El 70 % de las operaciones del metodo
//! piloto son busquedas sobre estas tablas, de modo que son un tipo de primera
//! clase del motor, no un apano.
//!
//! Una tabla pertenece a una version del metodo y queda registrada en la traza
//! de cada ejecucion: cambiar una tabla cambia resultados.

use indexmap::IndexMap;
use serde::{Deserialize, Serialize};

use crate::value::Value;

/// Columna de una tabla de referencia.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct TableColumn {
    /// Nombre de la columna, usado en las busquedas por nombre.
    pub name: String,
    /// Unidad de los valores, si la tienen.
    #[serde(default)]
    pub unit: Option<String>,
    /// Descripcion para el configurador.
    #[serde(default)]
    pub description: Option<String>,
}

/// Tabla de referencia completa.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct ReferenceTable {
    /// Identificador usado desde las formulas.
    pub name: String,
    /// Version de los datos. Dos ejecuciones con tablas distintas no son
    /// comparables aunque el metodo sea el mismo.
    pub version_id: String,
    /// Columnas, en orden.
    pub columns: Vec<TableColumn>,
    /// Filas, cada una con tantos valores como columnas.
    pub rows: Vec<Vec<Value>>,
    /// Procedencia documental.
    #[serde(default)]
    pub provenance: Option<String>,
}

/// Error al operar sobre una tabla.
#[derive(Debug, Clone, PartialEq, Eq, thiserror::Error)]
pub enum TableError {
    /// La tabla no existe en la definicion del metodo.
    #[error("tabla de referencia desconocida: `{0}`")]
    UnknownTable(String),
    /// El indice de columna esta fuera de rango.
    #[error("la tabla `{table}` tiene {columns} columnas; se pidio la {requested}")]
    ColumnOutOfRange {
        /// Nombre de la tabla.
        table: String,
        /// Columnas disponibles.
        columns: usize,
        /// Columna solicitada, base 1.
        requested: usize,
    },
    /// Alguna fila no tiene el numero de columnas declarado.
    #[error("la tabla `{table}`, fila {row}, tiene {found} valores y se esperaban {expected}")]
    RaggedRow {
        /// Nombre de la tabla.
        table: String,
        /// Fila, base 1.
        row: usize,
        /// Valores encontrados.
        found: usize,
        /// Valores esperados.
        expected: usize,
    },
}

impl ReferenceTable {
    /// Numero de columnas declaradas.
    #[must_use]
    pub fn width(&self) -> usize {
        self.columns.len()
    }

    /// Comprueba que todas las filas tengan la anchura declarada.
    ///
    /// # Errores
    ///
    /// Devuelve la primera fila irregular encontrada.
    pub fn validate(&self) -> Result<(), TableError> {
        let expected = self.width();
        for (index, row) in self.rows.iter().enumerate() {
            if row.len() != expected {
                return Err(TableError::RaggedRow {
                    table: self.name.clone(),
                    row: index + 1,
                    found: row.len(),
                    expected,
                });
            }
        }
        Ok(())
    }

    /// Valor de una celda por fila y columna, ambos base 1.
    #[must_use]
    pub fn cell(&self, row: usize, column: usize) -> Option<&Value> {
        self.rows
            .get(row.checked_sub(1)?)?
            .get(column.checked_sub(1)?)
    }

    /// Indice base 1 de una columna por nombre, sin distinguir mayusculas.
    #[must_use]
    pub fn column_index(&self, name: &str) -> Option<usize> {
        let target = name.trim().to_lowercase();
        self.columns
            .iter()
            .position(|c| c.name.trim().to_lowercase() == target)
            .map(|position| position + 1)
    }

    /// Valores de una columna, base 1.
    #[must_use]
    pub fn column(&self, index: usize) -> Vec<&Value> {
        self.rows
            .iter()
            .filter_map(|row| row.get(index.checked_sub(1).unwrap_or(usize::MAX)))
            .collect()
    }
}

/// Conjunto de tablas disponibles durante una ejecucion.
#[derive(Debug, Clone, Default)]
pub struct TableSet {
    tables: IndexMap<String, ReferenceTable>,
}

impl TableSet {
    /// Construye el conjunto, validando la forma de cada tabla.
    ///
    /// # Errores
    ///
    /// Devuelve el primer problema estructural encontrado.
    pub fn new(tables: Vec<ReferenceTable>) -> Result<Self, TableError> {
        let mut set = IndexMap::new();
        for table in tables {
            table.validate()?;
            set.insert(table.name.clone(), table);
        }
        Ok(Self { tables: set })
    }

    /// Busca una tabla por nombre.
    ///
    /// # Errores
    ///
    /// Devuelve `UnknownTable` si no existe: no se inventa una tabla vacia.
    pub fn get(&self, name: &str) -> Result<&ReferenceTable, TableError> {
        self.tables
            .get(name)
            .ok_or_else(|| TableError::UnknownTable(name.to_owned()))
    }

    /// Indica si el conjunto esta vacio.
    #[must_use]
    pub fn is_empty(&self) -> bool {
        self.tables.is_empty()
    }

    /// Nombres de las tablas disponibles.
    #[must_use]
    pub fn names(&self) -> Vec<&str> {
        self.tables.keys().map(String::as_str).collect()
    }

    /// Identificadores de version de cada tabla, para la traza.
    #[must_use]
    pub fn versions(&self) -> Vec<(String, String)> {
        self.tables
            .values()
            .map(|t| (t.name.clone(), t.version_id.clone()))
            .collect()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn sample() -> ReferenceTable {
        ReferenceTable {
            name: "patrones".to_owned(),
            version_id: "v1".to_owned(),
            columns: vec![
                TableColumn {
                    name: "codigo".into(),
                    unit: None,
                    description: None,
                },
                TableColumn {
                    name: "masa".into(),
                    unit: Some("g".into()),
                    description: None,
                },
            ],
            rows: vec![
                vec![Value::Text("P-1".into()), Value::Number(100.0)],
                vec![Value::Text("P-2".into()), Value::Number(500.0)],
            ],
            provenance: None,
        }
    }

    #[test]
    fn finds_a_column_by_name_ignoring_case() {
        assert_eq!(sample().column_index("MASA"), Some(2));
        assert_eq!(sample().column_index("inexistente"), None);
    }

    #[test]
    fn reads_a_cell_by_position() {
        assert_eq!(sample().cell(2, 2), Some(&Value::Number(500.0)));
        assert_eq!(sample().cell(3, 1), None);
        assert_eq!(sample().cell(0, 1), None);
    }

    #[test]
    fn rejects_a_ragged_table_instead_of_padding_it() {
        let mut table = sample();
        table.rows.push(vec![Value::Text("P-3".into())]);
        assert!(matches!(
            table.validate(),
            Err(TableError::RaggedRow { row: 3, .. })
        ));
    }

    #[test]
    fn an_unknown_table_is_an_error_not_an_empty_table() {
        let set = TableSet::new(vec![sample()]).expect("tabla valida");
        assert!(matches!(set.get("otra"), Err(TableError::UnknownTable(_))));
    }

    #[test]
    fn records_table_versions_for_the_trace() {
        let set = TableSet::new(vec![sample()]).expect("tabla valida");
        assert_eq!(
            set.versions(),
            vec![("patrones".to_owned(), "v1".to_owned())]
        );
    }
}
