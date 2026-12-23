//! Compilacion y validacion de una definicion de metodo.
//!
//! La compilacion es **previa** a cualquier ejecucion y recopila *todos* los
//! errores de definicion, no solo el primero: el configurador necesita
//! mostrarlos juntos. Una definicion que no compila no puede publicarse.

use calculation_dsl::{Expr, parse, validate_identifier};
use calculation_units::Unit;
use indexmap::IndexMap;

use crate::error::DefinitionError;
use crate::eval::LAZY_FORMS;
use crate::graph::DependencyGraph;
use crate::method::{BlockDef, DataType, MethodDefinition, VariableDef, VariableRole};
use crate::policy::NumericPolicy;
use crate::registry::FunctionRegistry;
use crate::table::TableSet;
use crate::value::Value;

/// Paso ejecutable derivado de una variable declarada.
#[derive(Debug, Clone)]
pub struct CompiledStep {
    /// Identificador de la variable.
    pub name: String,
    /// Papel dentro del metodo.
    pub role: VariableRole,
    /// Tipo declarado.
    pub data_type: DataType,
    /// Unidad resuelta contra el catalogo.
    pub unit: Option<Unit>,
    /// Texto original de la formula, conservado para la traza.
    pub source: Option<String>,
    /// Arbol de sintaxis compilado.
    pub expression: Option<Expr>,
    /// Valor fijo, para constantes.
    pub constant_value: Option<Value>,
    /// Si la entrada es obligatoria.
    pub required: bool,
    /// Politica numerica efectiva (la de la variable o la del metodo).
    pub policy: NumericPolicy,
    /// Dependencias directas, en orden alfabetico estable.
    pub dependencies: Vec<String>,
    /// La regla no ha sido aprobada: el resultado sera provisional.
    pub pending_approval: bool,
    /// Identificador tecnico cuando el significado no esta confirmado.
    pub technical_id: Option<String>,
    /// Bloque al que pertenece la columna. `None` para variables escalares.
    pub block: Option<String>,
    /// Nombre simple de la columna dentro de su bloque.
    pub column: Option<String>,
}

/// Bloque compilado: la lista de columnas y sus limites de filas.
#[derive(Debug, Clone)]
pub struct CompiledBlock {
    /// Identificador del bloque.
    pub name: String,
    /// Nombres simples de las columnas, en orden de declaracion.
    pub columns: Vec<String>,
    /// Numero minimo de filas.
    pub min_rows: usize,
    /// Numero maximo de filas, si esta acotado.
    pub max_rows: Option<usize>,
}

/// Metodo validado y listo para ejecutarse.
///
/// Es inmutable y reutilizable entre ejecuciones: compilar una vez y evaluar
/// muchas veces es la via de optimizacion prevista.
#[derive(Debug, Clone)]
pub struct CompiledMethod {
    /// Codigo del metodo.
    pub method_code: String,
    /// Version del metodo.
    pub version_id: String,
    /// Politica numerica por omision.
    pub policy: NumericPolicy,
    /// Pasos indexados por nombre, en orden de declaracion.
    pub steps: IndexMap<String, CompiledStep>,
    /// Orden topologico de ejecucion.
    pub order: Vec<String>,
    /// Grafo de dependencias, para recalculo incremental y visualizacion.
    pub graph: DependencyGraph,
    /// Tablas de referencia de esta version del metodo.
    pub tables: TableSet,
    /// Bloques repetibles, indexados por nombre.
    pub blocks: IndexMap<String, CompiledBlock>,
}

impl CompiledMethod {
    /// Valida y compila una definicion.
    ///
    /// # Errores
    ///
    /// Devuelve la lista completa de problemas encontrados.
    pub fn compile(
        definition: &MethodDefinition,
        registry: &dyn FunctionRegistry,
    ) -> Result<Self, Vec<DefinitionError>> {
        let mut errors: Vec<DefinitionError> = Vec::new();
        let mut steps: IndexMap<String, CompiledStep> = IndexMap::new();
        let mut blocks: IndexMap<String, CompiledBlock> = IndexMap::new();

        // --- Ambitos de resolucion -----------------------------------------
        //
        // Una formula escalar puede referenciar variables escalares y los
        // arrays publicados por los bloques (`bloque__columna`). Una formula
        // de columna puede ademas referenciar, por su nombre simple, a las
        // otras columnas de su misma fila.
        let scalar_names: Vec<String> = definition
            .variables
            .iter()
            .map(|v| v.name.clone())
            .collect();

        let mut export_names: Vec<String> = Vec::new();
        for block in &definition.blocks {
            for column in &block.columns {
                export_names.push(qualified_name(&block.name, &column.name));
            }
        }

        // --- Variables escalares -------------------------------------------
        let mut scalar_scope: Vec<&str> = scalar_names.iter().map(String::as_str).collect();
        scalar_scope.extend(export_names.iter().map(String::as_str));

        for variable in &definition.variables {
            if let Some(step) = compile_variable(
                variable,
                None,
                &scalar_scope,
                &[],
                definition,
                registry,
                &mut errors,
            ) {
                if steps.contains_key(&step.name) {
                    errors.push(DefinitionError::DuplicateVariable {
                        name: step.name.clone(),
                    });
                    continue;
                }
                steps.insert(step.name.clone(), step);
            }
        }

        // --- Bloques repetibles --------------------------------------------
        for block in &definition.blocks {
            if let Err(reason) = validate_identifier(&block.name) {
                errors.push(DefinitionError::InvalidIdentifier {
                    name: block.name.clone(),
                    reason: reason.to_string(),
                });
                continue;
            }
            if blocks.contains_key(&block.name) || scalar_names.contains(&block.name) {
                errors.push(DefinitionError::DuplicateVariable {
                    name: block.name.clone(),
                });
                continue;
            }
            if let (Some(max), min) = (block.max_rows, block.min_rows)
                && max < min
            {
                errors.push(DefinitionError::InconsistentDeclaration {
                    name: block.name.clone(),
                    reason: format!("max_rows ({max}) es menor que min_rows ({min})"),
                });
            }

            let mut own_columns: Vec<&str> =
                block.columns.iter().map(|c| c.name.as_str()).collect();
            // `fila_actual` es un nombre reservado del contexto de fila.
            if own_columns.contains(&"fila_actual") {
                errors.push(DefinitionError::InvalidIdentifier {
                    name: qualified_name(&block.name, "fila_actual"),
                    reason: "`fila_actual` esta reservado: es la posicion de la fila".to_owned(),
                });
                continue;
            }
            own_columns.push("fila_actual");

            for column in &block.columns {
                if let Some(mut step) = compile_variable(
                    column,
                    Some(block),
                    &scalar_scope,
                    &own_columns,
                    definition,
                    registry,
                    &mut errors,
                ) {
                    // La columna se publica con su nombre cualificado y sus
                    // dependencias de misma fila se cualifican tambien, para
                    // que el grafo y el orden topologico sean coherentes.
                    step.dependencies = step
                        .dependencies
                        .iter()
                        .filter(|dep| dep.as_str() != "fila_actual")
                        .map(|dep| {
                            if own_columns.contains(&dep.as_str()) {
                                qualified_name(&block.name, dep)
                            } else {
                                dep.clone()
                            }
                        })
                        .collect();
                    if steps.contains_key(&step.name) {
                        errors.push(DefinitionError::DuplicateVariable {
                            name: step.name.clone(),
                        });
                        continue;
                    }
                    steps.insert(step.name.clone(), step);
                }
            }

            blocks.insert(
                block.name.clone(),
                CompiledBlock {
                    name: block.name.clone(),
                    columns: block.columns.iter().map(|c| c.name.clone()).collect(),
                    min_rows: block.min_rows,
                    max_rows: block.max_rows,
                },
            );
        }

        let mut graph = DependencyGraph::new();
        for step in steps.values() {
            graph.add(step.name.clone(), step.dependencies.clone());
        }

        let order = match graph.topological_order() {
            Ok(order) => order,
            Err(error) => {
                errors.push(error);
                Vec::new()
            }
        };

        let tables = match TableSet::new(definition.reference_tables.clone()) {
            Ok(set) => set,
            Err(error) => {
                errors.push(DefinitionError::InconsistentDeclaration {
                    name: "reference_tables".to_owned(),
                    reason: error.to_string(),
                });
                TableSet::default()
            }
        };

        if errors.is_empty() {
            Ok(Self {
                method_code: definition.method_code.clone(),
                version_id: definition.version_id.clone(),
                policy: definition.policy.clone(),
                steps,
                order,
                graph,
                tables,
                blocks,
            })
        } else {
            Err(errors)
        }
    }

    /// Variables de entrada obligatorias.
    #[must_use]
    pub fn required_inputs(&self) -> Vec<&str> {
        self.steps
            .values()
            .filter(|s| s.role == VariableRole::Input && s.required)
            .map(|s| s.name.as_str())
            .collect()
    }

    /// Variables publicadas como resultado.
    #[must_use]
    pub fn results(&self) -> Vec<&str> {
        self.steps
            .values()
            .filter(|s| s.role == VariableRole::Result)
            .map(|s| s.name.as_str())
            .collect()
    }
}

/// Compila una variable escalar o una columna de bloque en un paso.
///
/// Devuelve `None` cuando la declaracion es tan invalida que no tiene sentido
/// construir el paso; los errores quedan acumulados igualmente.
#[allow(clippy::too_many_arguments)]
fn compile_variable(
    variable: &VariableDef,
    block: Option<&BlockDef>,
    scalar_scope: &[&str],
    row_scope: &[&str],
    definition: &MethodDefinition,
    registry: &dyn FunctionRegistry,
    errors: &mut Vec<DefinitionError>,
) -> Option<CompiledStep> {
    let display_name = match block {
        Some(b) => qualified_name(&b.name, &variable.name),
        None => variable.name.clone(),
    };

    if let Err(reason) = validate_identifier(&variable.name) {
        errors.push(DefinitionError::InvalidIdentifier {
            name: display_name,
            reason: reason.to_string(),
        });
        return None;
    }

    let unit = match resolve_unit(variable) {
        Ok(unit) => unit,
        Err(error) => {
            errors.push(error);
            None
        }
    };

    if let Err(error) = check_declaration(variable) {
        errors.push(error);
        return None;
    }

    let mut expression = None;
    let mut dependencies: Vec<String> = Vec::new();

    if let Some(source) = &variable.formula {
        match parse(source) {
            Ok(expr) => {
                for reference in expr.referenced_variables() {
                    let known = scalar_scope.contains(&reference.as_str())
                        || row_scope.contains(&reference.as_str());
                    if !known {
                        errors.push(DefinitionError::UnresolvedReference {
                            name: display_name.clone(),
                            missing: reference.clone(),
                        });
                    }
                }
                collect_call_errors(variable, &expr, registry, errors);
                dependencies = expr.referenced_variables().into_iter().collect();
                expression = Some(expr);
            }
            Err(error) => {
                errors.push(DefinitionError::from_parse(&display_name, &error));
            }
        }
    }

    Some(CompiledStep {
        name: display_name,
        role: variable.role,
        data_type: variable.data_type,
        unit,
        source: variable.formula.clone(),
        expression,
        constant_value: variable.constant_value.clone(),
        required: variable.required,
        policy: variable
            .policy
            .clone()
            .unwrap_or_else(|| definition.policy.clone()),
        dependencies,
        pending_approval: variable.pending_approval,
        technical_id: variable.technical_id.clone(),
        block: block.map(|b| b.name.clone()),
        column: block.map(|_| variable.name.clone()),
    })
}

/// Nombre con el que una columna de bloque se publica al resto del metodo.
#[must_use]
pub fn qualified_name(block: &str, column: &str) -> String {
    format!("{block}__{column}")
}

fn resolve_unit(variable: &VariableDef) -> Result<Option<Unit>, DefinitionError> {
    match &variable.unit {
        None => Ok(None),
        Some(symbol) => Unit::parse(symbol)
            .map(Some)
            .map_err(|e| DefinitionError::from_unit(&variable.name, &e)),
    }
}

fn check_declaration(variable: &VariableDef) -> Result<(), DefinitionError> {
    let inconsistent = |reason: &str| DefinitionError::InconsistentDeclaration {
        name: variable.name.clone(),
        reason: reason.to_owned(),
    };

    match variable.role {
        VariableRole::Input if variable.formula.is_some() => Err(inconsistent(
            "una variable de entrada no puede declarar formula",
        )),
        VariableRole::Constant if variable.constant_value.is_none() => {
            Err(inconsistent("una constante debe declarar su valor"))
        }
        VariableRole::Constant if variable.formula.is_some() => {
            Err(inconsistent("una constante no puede declarar formula"))
        }
        role if role.is_derived() && variable.formula.is_none() => {
            Err(inconsistent("una variable derivada debe declarar formula"))
        }
        _ => Ok(()),
    }
}

fn collect_call_errors(
    variable: &VariableDef,
    expression: &Expr,
    registry: &dyn FunctionRegistry,
    errors: &mut Vec<DefinitionError>,
) {
    match expression {
        Expr::Call { name, args, .. } => {
            if LAZY_FORMS.contains(&name.as_str()) {
                // `si` acepta dos o tres argumentos; `si_error`, exactamente dos.
                let valid = match name.as_str() {
                    "si" => (2..=3).contains(&args.len()),
                    _ => args.len() == 2,
                };
                if !valid {
                    errors.push(DefinitionError::ArityMismatch {
                        name: variable.name.clone(),
                        function: name.clone(),
                        expected: if name == "si" {
                            "2 o 3".to_owned()
                        } else {
                            "2".to_owned()
                        },
                        received: args.len(),
                    });
                }
                for arg in args {
                    collect_call_errors(variable, arg, registry, errors);
                }
                return;
            }
            match registry.signature(name) {
                None => errors.push(DefinitionError::UnknownFunction {
                    name: variable.name.clone(),
                    function: name.clone(),
                }),
                Some(signature) if !signature.accepts(args.len()) => {
                    errors.push(DefinitionError::ArityMismatch {
                        name: variable.name.clone(),
                        function: name.clone(),
                        expected: signature.arity_description(),
                        received: args.len(),
                    });
                }
                Some(_) => {}
            }
            for arg in args {
                collect_call_errors(variable, arg, registry, errors);
            }
        }
        Expr::Unary { operand, .. } => collect_call_errors(variable, operand, registry, errors),
        Expr::Binary { left, right, .. } => {
            collect_call_errors(variable, left, registry, errors);
            collect_call_errors(variable, right, registry, errors);
        }
        _ => {}
    }
}
