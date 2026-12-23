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
use crate::method::{DataType, MethodDefinition, VariableDef, VariableRole};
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

        let declared: Vec<&str> = definition
            .variables
            .iter()
            .map(|v| v.name.as_str())
            .collect();

        for variable in &definition.variables {
            if let Err(reason) = validate_identifier(&variable.name) {
                errors.push(DefinitionError::InvalidIdentifier {
                    name: variable.name.clone(),
                    reason: reason.to_string(),
                });
                continue;
            }
            if steps.contains_key(&variable.name) {
                errors.push(DefinitionError::DuplicateVariable {
                    name: variable.name.clone(),
                });
                continue;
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
                continue;
            }

            let mut expression = None;
            let mut dependencies: Vec<String> = Vec::new();

            if let Some(source) = &variable.formula {
                match parse(source) {
                    Ok(expr) => {
                        validate_references(variable, &expr, &declared, registry, &mut errors);
                        dependencies = expr.referenced_variables().into_iter().collect();
                        expression = Some(expr);
                    }
                    Err(error) => {
                        errors.push(DefinitionError::from_parse(&variable.name, &error));
                    }
                }
            }

            steps.insert(
                variable.name.clone(),
                CompiledStep {
                    name: variable.name.clone(),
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
                    dependencies: dependencies.clone(),
                    pending_approval: variable.pending_approval,
                    technical_id: variable.technical_id.clone(),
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

fn validate_references(
    variable: &VariableDef,
    expression: &Expr,
    declared: &[&str],
    registry: &dyn FunctionRegistry,
    errors: &mut Vec<DefinitionError>,
) {
    for reference in expression.referenced_variables() {
        if !declared.contains(&reference.as_str()) {
            errors.push(DefinitionError::UnresolvedReference {
                name: variable.name.clone(),
                missing: reference,
            });
        }
    }
    collect_call_errors(variable, expression, registry, errors);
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
