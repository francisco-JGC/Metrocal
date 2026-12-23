//! Evaluador determinista.
//!
//! Garantias:
//! - El orden de las operaciones es el orden topologico compilado y no se
//!   reordena por optimizacion.
//! - La aritmetica es IEEE 754 binary64 y no se introducen redondeos que la
//!   politica no declare.
//! - Un resultado no finito, una division por cero o un argumento fuera de
//!   dominio producen un **error**, nunca `NaN`, `Inf` ni un cero implicito.
//! - Un dato ausente o no aplicable se **propaga** como tal y queda registrado
//!   como advertencia; no se sustituye por cero.

use calculation_dsl::{BinaryOp, Expr, UnaryOp};
use std::collections::BTreeSet;

use indexmap::IndexMap;

use crate::error::{EvaluationError, Warning};
use crate::method::{DataType, VariableRole};
use crate::plan::{CompiledMethod, CompiledStep, qualified_name};
use crate::policy::NumericPolicy;
use crate::registry::{CallContext, FunctionRegistry};
use crate::table::TableSet;
use crate::value::Value;

/// Condicional. Sus ramas **no** se evaluan por adelantado: una rama no
/// tomada puede contener una division por cero legitima.
pub const FORM_IF: &str = "si";

/// Captura de error. Evalua la alternativa solo si la primera expresion falla.
///
/// A diferencia de `IFERROR` de Excel, **no** convierte el error en vacio en
/// silencio: deja constancia en las advertencias de que hubo un error.
pub const FORM_IF_ERROR: &str = "si_error";

/// Formas perezosas, resueltas por el evaluador y no por el catalogo.
pub const LAZY_FORMS: &[&str] = &[FORM_IF, FORM_IF_ERROR];

/// Ambito de resolucion de variables durante la evaluacion.
///
/// Dentro de un bloque, el nombre simple de una columna resuelve al valor de
/// la **fila actual**; fuera, los nombres resuelven al estado global, donde
/// cada columna de bloque vive como un array bajo `bloque__columna`.
pub(crate) struct Scope<'a> {
    /// Valores de la fila en curso, cuando se evalua una columna de bloque.
    row: Option<&'a IndexMap<String, Value>>,
    /// Estado global del metodo.
    global: &'a IndexMap<String, Value>,
}

impl<'a> Scope<'a> {
    fn global(global: &'a IndexMap<String, Value>) -> Self {
        Self { row: None, global }
    }

    fn with_row(row: &'a IndexMap<String, Value>, global: &'a IndexMap<String, Value>) -> Self {
        Self {
            row: Some(row),
            global,
        }
    }

    fn get(&self, name: &str) -> Option<&Value> {
        self.row
            .and_then(|row| row.get(name))
            .or_else(|| self.global.get(name))
    }
}

/// Limites de ejecucion. Protegen al servicio ante definiciones abusivas.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct ExecutionLimits {
    /// Numero maximo de pasos evaluados.
    pub max_steps: usize,
    /// Numero maximo de nodos de expresion evaluados en toda la ejecucion.
    pub max_nodes: usize,
}

impl Default for ExecutionLimits {
    fn default() -> Self {
        Self {
            max_steps: 5_000,
            max_nodes: 200_000,
        }
    }
}

/// Observacion de un paso, entregada a quien construye la traza.
#[derive(Debug)]
pub struct StepObservation<'a> {
    /// Posicion del paso en el orden de ejecucion (base 0).
    pub index: usize,
    /// Variable calculada.
    pub variable: &'a str,
    /// Papel de la variable.
    pub role: VariableRole,
    /// Texto original de la formula, si existe.
    pub source: Option<&'a str>,
    /// Valores de las dependencias utilizadas, en orden.
    pub inputs: &'a [(String, Value)],
    /// Resultado sin formatear.
    pub raw: &'a Value,
    /// Resultado tras aplicar la politica de publicacion.
    pub formatted: &'a Value,
    /// Unidad declarada.
    pub unit: Option<&'a str>,
    /// Identificador de la politica numerica aplicada.
    pub policy_id: &'a str,
}

/// Receptor de observaciones de ejecucion.
///
/// El nucleo no decide como se persiste la traza: solo la emite.
pub trait ExecutionObserver {
    /// Se invoca una vez por paso ejecutado, en orden.
    fn on_step(&mut self, observation: &StepObservation<'_>);

    /// Se invoca por cada advertencia generada.
    fn on_warning(&mut self, warning: &Warning);
}

/// Observador que descarta todo. Util en benchmarks y validaciones rapidas.
#[derive(Debug, Default, Clone, Copy)]
pub struct NullObserver;

impl ExecutionObserver for NullObserver {
    fn on_step(&mut self, _observation: &StepObservation<'_>) {}
    fn on_warning(&mut self, _warning: &Warning) {}
}

/// Resultado completo de una ejecucion.
#[derive(Debug, Clone, PartialEq)]
pub struct ExecutionOutcome {
    /// Valores sin formatear de todas las variables, en orden de ejecucion.
    pub values: IndexMap<String, Value>,
    /// Valores tras aplicar la politica de publicacion.
    pub formatted: IndexMap<String, Value>,
    /// Advertencias emitidas.
    pub warnings: Vec<Warning>,
    /// Numero de nodos de expresion evaluados.
    pub evaluated_nodes: usize,
    /// Variables cuyo valor depende de una regla pendiente de aprobacion
    /// metrologica. Su resultado es **provisional**: se calcula y se muestra,
    /// pero no puede sustentar un certificado.
    pub provisional: BTreeSet<String>,
}

impl ExecutionOutcome {
    /// Valor sin formatear de una variable.
    #[must_use]
    pub fn value(&self, name: &str) -> Option<&Value> {
        self.values.get(name)
    }

    /// Indica si algun resultado es provisional.
    #[must_use]
    pub fn has_provisional_results(&self) -> bool {
        !self.provisional.is_empty()
    }
}

/// Ejecuta un metodo compilado con las entradas dadas.
///
/// # Errores
///
/// Cualquier error detiene la ejecucion: no se publican resultados parciales
/// derivados de una operacion invalida.
pub fn evaluate(
    method: &CompiledMethod,
    inputs: &IndexMap<String, Value>,
    registry: &dyn FunctionRegistry,
    observer: &mut dyn ExecutionObserver,
    limits: ExecutionLimits,
) -> Result<ExecutionOutcome, EvaluationError> {
    if method.order.len() > limits.max_steps {
        return Err(EvaluationError::ExecutionLimit {
            detail: format!(
                "{} pasos exceden el maximo de {}",
                method.order.len(),
                limits.max_steps
            ),
        });
    }

    let tables = &method.tables;
    let block_rows = block_row_counts(method, inputs)?;
    let mut provisional: BTreeSet<String> = BTreeSet::new();
    let mut state: IndexMap<String, Value> = IndexMap::with_capacity(method.order.len());
    let mut formatted: IndexMap<String, Value> = IndexMap::with_capacity(method.order.len());
    let mut warnings: Vec<Warning> = Vec::new();
    let mut budget = NodeBudget {
        remaining: limits.max_nodes,
        used: 0,
    };

    for (index, name) in method.order.iter().enumerate() {
        let Some(step) = method.steps.get(name) else {
            continue;
        };

        // Una regla pendiente contamina a todo lo que depende de ella.
        if step.pending_approval || step.dependencies.iter().any(|d| provisional.contains(d)) {
            provisional.insert(step.name.clone());
        }

        let raw = compute_step(
            step,
            inputs,
            &state,
            registry,
            tables,
            &block_rows,
            &mut warnings,
            &mut budget,
        )?;
        let published = publish(&raw, &step.policy);

        let used_inputs: Vec<(String, Value)> = step
            .dependencies
            .iter()
            .map(|dep| {
                (
                    dep.clone(),
                    state.get(dep).cloned().unwrap_or(Value::Missing),
                )
            })
            .collect();

        observer.on_step(&StepObservation {
            index,
            variable: &step.name,
            role: step.role,
            source: step.source.as_deref(),
            inputs: &used_inputs,
            raw: &raw,
            formatted: &published,
            unit: step.unit.as_ref().map(|u| u.symbol()),
            policy_id: &step.policy.id,
        });

        state.insert(step.name.clone(), raw);
        formatted.insert(step.name.clone(), published);
    }

    for warning in &warnings {
        observer.on_warning(warning);
    }

    if !provisional.is_empty() {
        warnings.push(Warning::new(
            "resultado_provisional",
            provisional.iter().cloned().collect::<Vec<_>>().join(", "),
            "depende de una regla pendiente de aprobacion metrologica; \
             no puede sustentar un certificado oficial",
        ));
    }

    Ok(ExecutionOutcome {
        values: state,
        formatted,
        warnings,
        evaluated_nodes: budget.used,
        provisional,
    })
}

struct NodeBudget {
    remaining: usize,
    used: usize,
}

impl NodeBudget {
    fn consume(&mut self) -> Result<(), EvaluationError> {
        if self.remaining == 0 {
            return Err(EvaluationError::ExecutionLimit {
                detail: "se agoto el presupuesto de nodos de expresion".to_owned(),
            });
        }
        self.remaining -= 1;
        self.used += 1;
        Ok(())
    }
}

/// Determina el numero de filas de cada bloque a partir de las entradas.
///
/// Las columnas de entrada de un bloque llegan como arrays bajo su nombre
/// cualificado. Todas las que esten presentes deben medir lo mismo; el
/// numero de filas del bloque es esa longitud comun.
fn block_row_counts(
    method: &CompiledMethod,
    inputs: &IndexMap<String, Value>,
) -> Result<IndexMap<String, usize>, EvaluationError> {
    let mut rows: IndexMap<String, usize> = IndexMap::new();
    for block in method.blocks.values() {
        let mut detected: Option<usize> = None;
        for column in &block.columns {
            let qualified = qualified_name(&block.name, column);
            let Some(value) = inputs.get(&qualified) else {
                continue;
            };
            let Some(items) = value.as_array() else {
                return Err(EvaluationError::TypeMismatch {
                    context: qualified,
                    expected: "array (una posicion por fila del bloque)".to_owned(),
                    received: value.type_name().to_owned(),
                });
            };
            match detected {
                None => detected = Some(items.len()),
                Some(previous) if previous != items.len() => {
                    return Err(EvaluationError::TypeMismatch {
                        context: block.name.clone(),
                        expected: format!("columnas de {previous} filas"),
                        received: format!("`{qualified}` tiene {}", items.len()),
                    });
                }
                Some(_) => {}
            }
        }
        let count = detected.unwrap_or(0);
        if count < block.min_rows {
            return Err(EvaluationError::ExecutionLimit {
                detail: format!(
                    "el bloque `{}` exige al menos {} filas y recibio {count}",
                    block.name, block.min_rows
                ),
            });
        }
        if let Some(max) = block.max_rows
            && count > max
        {
            return Err(EvaluationError::ExecutionLimit {
                detail: format!(
                    "el bloque `{}` admite como maximo {max} filas y recibio {count}",
                    block.name
                ),
            });
        }
        rows.insert(block.name.clone(), count);
    }
    Ok(rows)
}

#[allow(clippy::too_many_arguments)]
fn compute_step(
    step: &CompiledStep,
    inputs: &IndexMap<String, Value>,
    state: &IndexMap<String, Value>,
    registry: &dyn FunctionRegistry,
    tables: &TableSet,
    block_rows: &IndexMap<String, usize>,
    warnings: &mut Vec<Warning>,
    budget: &mut NodeBudget,
) -> Result<Value, EvaluationError> {
    if let Some(block) = &step.block {
        let rows = block_rows.get(block).copied().unwrap_or(0);
        return compute_block_column(
            step, block, rows, inputs, state, registry, tables, warnings, budget,
        );
    }

    match step.role {
        VariableRole::Constant => Ok(step.constant_value.clone().unwrap_or(Value::Missing)),
        VariableRole::Input => match inputs.get(&step.name) {
            Some(value) => {
                check_type(&step.name, step.data_type, value)?;
                Ok(value.clone())
            }
            None if step.required => Err(EvaluationError::MissingInput {
                name: step.name.clone(),
            }),
            None => {
                warnings.push(Warning::new(
                    "entrada_opcional_ausente",
                    &step.name,
                    "la entrada opcional no fue capturada; se propaga como ausente",
                ));
                Ok(Value::Missing)
            }
        },
        VariableRole::Intermediate | VariableRole::Result => {
            let Some(expression) = &step.expression else {
                return Err(EvaluationError::MissingInput {
                    name: step.name.clone(),
                });
            };
            let scope = Scope::global(state);
            let value = eval_expr(
                expression, &step.name, &scope, registry, tables, warnings, budget,
            )?;
            if let Value::Number(n) = value {
                return Ok(Value::Number(step.policy.apply_intermediate(n)));
            }
            Ok(value)
        }
    }
}

/// Evalua una columna de bloque: la misma formula, una vez por fila.
///
/// La ejecucion es por columnas en orden topologico; las dependencias de
/// misma fila ya estan en el estado global como arrays y se indexan por fila.
#[allow(clippy::too_many_arguments)]
fn compute_block_column(
    step: &CompiledStep,
    block: &str,
    rows: usize,
    inputs: &IndexMap<String, Value>,
    state: &IndexMap<String, Value>,
    registry: &dyn FunctionRegistry,
    tables: &TableSet,
    warnings: &mut Vec<Warning>,
    budget: &mut NodeBudget,
) -> Result<Value, EvaluationError> {
    match step.role {
        VariableRole::Constant => {
            // Una constante de bloque replica su valor en todas las filas.
            let value = step.constant_value.clone().unwrap_or(Value::Missing);
            Ok(Value::Array(vec![value; rows]))
        }
        VariableRole::Input => match inputs.get(&step.name) {
            Some(Value::Array(items)) => {
                for item in items {
                    check_type(&step.name, step.data_type, item)?;
                }
                Ok(Value::Array(items.clone()))
            }
            Some(other) => Err(EvaluationError::TypeMismatch {
                context: step.name.clone(),
                expected: "array (una posicion por fila del bloque)".to_owned(),
                received: other.type_name().to_owned(),
            }),
            None if step.required => Err(EvaluationError::MissingInput {
                name: step.name.clone(),
            }),
            None => {
                warnings.push(Warning::new(
                    "entrada_opcional_ausente",
                    &step.name,
                    "columna no capturada; cada fila se propaga como ausente",
                ));
                Ok(Value::Array(vec![Value::Missing; rows]))
            }
        },
        VariableRole::Intermediate | VariableRole::Result => {
            let Some(expression) = &step.expression else {
                return Err(EvaluationError::MissingInput {
                    name: step.name.clone(),
                });
            };
            let column_name = step.column.as_deref().unwrap_or(&step.name);
            let mut results = Vec::with_capacity(rows);
            for index in 0..rows {
                // Fila actual: cada columna ya calculada del bloque, por su
                // nombre simple, con el valor de esta fila.
                let mut row: IndexMap<String, Value> = IndexMap::new();
                for (name, value) in state {
                    let Some(prefix) = name.strip_prefix(block) else {
                        continue;
                    };
                    let Some(bare) = prefix.strip_prefix("__") else {
                        continue;
                    };
                    if let Some(items) = value.as_array() {
                        row.insert(
                            bare.to_owned(),
                            items.get(index).cloned().unwrap_or(Value::Missing),
                        );
                    }
                }
                // `fila_actual` es la posicion 1-based de la fila: permite
                // formulas que dependen de la posicion (como la masa
                // convencional por punto de calibracion) sin duplicarlas.
                row.insert("fila_actual".to_owned(), Value::Number((index + 1) as f64));
                let context = format!("{}[{index}]", step.name);
                let scope = Scope::with_row(&row, state);
                let value = eval_expr(
                    expression, &context, &scope, registry, tables, warnings, budget,
                )?;
                let value = if let Value::Number(n) = value {
                    Value::Number(step.policy.apply_intermediate(n))
                } else {
                    value
                };
                results.push(value);
            }
            let _ = column_name;
            Ok(Value::Array(results))
        }
    }
}

fn publish(value: &Value, policy: &NumericPolicy) -> Value {
    match value {
        Value::Number(n) => Value::Number(policy.apply_output(*n)),
        Value::Array(items) => Value::Array(items.iter().map(|v| publish(v, policy)).collect()),
        other => other.clone(),
    }
}

fn check_type(context: &str, expected: DataType, value: &Value) -> Result<(), EvaluationError> {
    if value.is_absent() {
        return Ok(());
    }
    let matches = match expected {
        DataType::Number => matches!(value, Value::Number(_)),
        DataType::Text => matches!(value, Value::Text(_)),
        DataType::Boolean => matches!(value, Value::Boolean(_)),
        DataType::NumberArray => value
            .as_array()
            .is_some_and(|items| items.iter().all(|v| matches!(v, Value::Number(_)))),
    };
    if matches {
        return Ok(());
    }
    Err(EvaluationError::TypeMismatch {
        context: context.to_owned(),
        expected: format!("{expected:?}"),
        received: value.type_name().to_owned(),
    })
}

#[allow(clippy::too_many_arguments)]
fn eval_expr(
    expression: &Expr,
    context: &str,
    scope: &Scope<'_>,
    registry: &dyn FunctionRegistry,
    tables: &TableSet,
    warnings: &mut Vec<Warning>,
    budget: &mut NodeBudget,
) -> Result<Value, EvaluationError> {
    budget.consume()?;

    match expression {
        Expr::Number { value, .. } => Ok(Value::Number(*value)),
        Expr::Text { value, .. } => Ok(Value::Text(value.clone())),
        Expr::Boolean { value, .. } => Ok(Value::Boolean(*value)),
        Expr::Variable { name, .. } => Ok(scope.get(name).cloned().unwrap_or(Value::Missing)),
        Expr::Call { name, args, .. } => {
            if LAZY_FORMS.contains(&name.as_str()) {
                return eval_lazy_form(
                    name, args, context, scope, registry, tables, warnings, budget,
                );
            }
            let mut evaluated = Vec::with_capacity(args.len());
            for arg in args {
                evaluated.push(eval_expr(
                    arg, context, scope, registry, tables, warnings, budget,
                )?);
            }
            registry.call(name, &evaluated, &CallContext::new(context, tables))
        }
        Expr::Unary { op, operand, .. } => {
            let value = eval_expr(operand, context, scope, registry, tables, warnings, budget)?;
            if value.is_absent() {
                warn_absent(context, &value, warnings);
                return Ok(value);
            }
            match op {
                UnaryOp::Negate => {
                    let n = require_number(context, &value)?;
                    finite(context, -n, "negacion")
                }
                UnaryOp::Not => {
                    let b = require_boolean(context, &value)?;
                    Ok(Value::Boolean(!b))
                }
            }
        }
        Expr::Binary {
            op, left, right, ..
        } => {
            let lhs = eval_expr(left, context, scope, registry, tables, warnings, budget)?;
            let rhs = eval_expr(right, context, scope, registry, tables, warnings, budget)?;
            // La igualdad y la desigualdad SI pueden examinar un ausente:
            // `x == ""` es la prueba de vacio de los metodos importados
            // (semantica de celda vacia de Excel). El resto de operadores
            // propaga el ausente: un ausente no se ordena ni se opera.
            let comparing = matches!(op, BinaryOp::Equal | BinaryOp::NotEqual);
            if !comparing {
                if lhs.is_absent() {
                    warn_absent(context, &lhs, warnings);
                    return Ok(lhs);
                }
                if rhs.is_absent() {
                    warn_absent(context, &rhs, warnings);
                    return Ok(rhs);
                }
            }
            apply_binary(*op, context, &lhs, &rhs)
        }
    }
}

/// Resuelve las formas que no deben evaluar todos sus argumentos.
#[allow(clippy::too_many_arguments)]
fn eval_lazy_form(
    name: &str,
    args: &[Expr],
    context: &str,
    scope: &Scope<'_>,
    registry: &dyn FunctionRegistry,
    tables: &TableSet,
    warnings: &mut Vec<Warning>,
    budget: &mut NodeBudget,
) -> Result<Value, EvaluationError> {
    match name {
        FORM_IF => {
            let (Some(condition), Some(on_true)) = (args.first(), args.get(1)) else {
                return Err(EvaluationError::DomainError {
                    context: context.to_owned(),
                    function: FORM_IF.to_owned(),
                    detail: "se esperaban al menos la condicion y la rama verdadera".to_owned(),
                });
            };
            let decision = eval_expr(
                condition, context, scope, registry, tables, warnings, budget,
            )?;
            if decision.is_absent() {
                warn_absent(context, &decision, warnings);
                return Ok(decision);
            }
            let taken = require_boolean(context, &decision)?;
            // Solo se evalua la rama tomada: la otra puede contener una
            // division por cero perfectamente legitima.
            match (taken, args.get(2)) {
                (true, _) => eval_expr(on_true, context, scope, registry, tables, warnings, budget),
                (false, Some(on_false)) => {
                    eval_expr(on_false, context, scope, registry, tables, warnings, budget)
                }
                (false, None) => Ok(Value::NotApplicable),
            }
        }
        FORM_IF_ERROR => {
            let (Some(attempt), Some(fallback)) = (args.first(), args.get(1)) else {
                return Err(EvaluationError::DomainError {
                    context: context.to_owned(),
                    function: FORM_IF_ERROR.to_owned(),
                    detail: "se esperaban la expresion y su alternativa".to_owned(),
                });
            };
            match eval_expr(attempt, context, scope, registry, tables, warnings, budget) {
                Ok(value) => Ok(value),
                Err(error) => {
                    // El error se captura, pero **no** se silencia: queda en
                    // las advertencias para que la auditoria lo vea.
                    warnings.push(Warning::new(
                        "error_capturado",
                        context,
                        format!("se aplico la alternativa de `si_error` tras: {error}"),
                    ));
                    eval_expr(fallback, context, scope, registry, tables, warnings, budget)
                }
            }
        }
        other => Err(EvaluationError::DomainError {
            context: context.to_owned(),
            function: other.to_owned(),
            detail: "forma perezosa no reconocida".to_owned(),
        }),
    }
}

fn warn_absent(context: &str, value: &Value, warnings: &mut Vec<Warning>) {
    warnings.push(Warning::new(
        "valor_ausente_propagado",
        context,
        format!(
            "un operando es `{}`; el resultado se propaga sin sustituirlo por cero",
            value.type_name()
        ),
    ));
}

fn apply_binary(
    op: BinaryOp,
    context: &str,
    lhs: &Value,
    rhs: &Value,
) -> Result<Value, EvaluationError> {
    match op {
        BinaryOp::Add | BinaryOp::Subtract | BinaryOp::Multiply => {
            let a = require_number(context, lhs)?;
            let b = require_number(context, rhs)?;
            let result = match op {
                BinaryOp::Add => a + b,
                BinaryOp::Subtract => a - b,
                _ => a * b,
            };
            finite(context, result, "desbordamiento aritmetico")
        }
        BinaryOp::Divide => {
            let a = require_number(context, lhs)?;
            let b = require_number(context, rhs)?;
            if b == 0.0 {
                return Err(EvaluationError::DivisionByZero {
                    context: context.to_owned(),
                });
            }
            finite(context, a / b, "desbordamiento en division")
        }
        BinaryOp::Power => {
            let base = require_number(context, lhs)?;
            let exponent = require_number(context, rhs)?;
            if base == 0.0 && exponent < 0.0 {
                return Err(EvaluationError::DivisionByZero {
                    context: context.to_owned(),
                });
            }
            if base < 0.0 && exponent.fract() != 0.0 {
                return Err(EvaluationError::DomainError {
                    context: context.to_owned(),
                    function: "^".to_owned(),
                    detail: "base negativa con exponente no entero".to_owned(),
                });
            }
            finite(context, base.powf(exponent), "desbordamiento en potencia")
        }
        BinaryOp::Equal => Ok(Value::Boolean(compare_equal(lhs, rhs))),
        BinaryOp::NotEqual => Ok(Value::Boolean(!compare_equal(lhs, rhs))),
        BinaryOp::Less | BinaryOp::LessOrEqual | BinaryOp::Greater | BinaryOp::GreaterOrEqual => {
            let ordering = compare_order(context, lhs, rhs)?;
            let result = match op {
                BinaryOp::Less => ordering == std::cmp::Ordering::Less,
                BinaryOp::LessOrEqual => ordering != std::cmp::Ordering::Greater,
                BinaryOp::Greater => ordering == std::cmp::Ordering::Greater,
                _ => ordering != std::cmp::Ordering::Less,
            };
            Ok(Value::Boolean(result))
        }
        BinaryOp::And => {
            let a = require_boolean(context, lhs)?;
            let b = require_boolean(context, rhs)?;
            Ok(Value::Boolean(a && b))
        }
        BinaryOp::Or => {
            let a = require_boolean(context, lhs)?;
            let b = require_boolean(context, rhs)?;
            Ok(Value::Boolean(a || b))
        }
    }
}

// La igualdad numerica es exacta por diseno: cualquier tolerancia debe
// declararse en la definicion del metodo, nunca ocultarse en el evaluador.
#[allow(clippy::float_cmp)]
fn compare_equal(lhs: &Value, rhs: &Value) -> bool {
    match (lhs, rhs) {
        // La comparacion numerica es exacta en binary64. Las tolerancias
        // metrologicas se declaran en la definicion del metodo, no aqui.
        (Value::Number(a), Value::Number(b)) => a == b,
        (Value::Text(a), Value::Text(b)) => a == b,
        (Value::Boolean(a), Value::Boolean(b)) => a == b,
        // Semantica de celda vacia de Excel: `x = ""` es la prueba de vacio
        // de los metodos importados, y una celda vacia la supera. Un dato
        // ausente es igual a la cadena vacia y a otro ausente, pero NUNCA a
        // cero: cero sigue siendo un valor medido.
        (Value::Missing, Value::Text(t)) | (Value::Text(t), Value::Missing) => t.is_empty(),
        (Value::Missing, Value::Missing) => true,
        _ => false,
    }
}

/// Ordena dos valores escalares con el criterio de Excel.
///
/// Entre tipos distintos rige el orden total de Excel: numero < texto <
/// logico. Los metodos importados dependen de el (por ejemplo, `"" > 20` es
/// verdadero y asi el factor k de un punto sin datos queda en 2, igual que
/// en el libro original). Dentro de un mismo tipo, el orden natural; el
/// texto se compara sin distinguir mayusculas, como hace Excel.
fn compare_order(
    context: &str,
    lhs: &Value,
    rhs: &Value,
) -> Result<std::cmp::Ordering, EvaluationError> {
    fn rank(value: &Value) -> Option<u8> {
        match value {
            Value::Number(_) => Some(0),
            Value::Text(_) => Some(1),
            Value::Boolean(_) => Some(2),
            _ => None,
        }
    }
    let (Some(a), Some(b)) = (rank(lhs), rank(rhs)) else {
        return Err(EvaluationError::TypeMismatch {
            context: context.to_owned(),
            expected: "valores escalares comparables".to_owned(),
            received: format!("{} y {}", lhs.type_name(), rhs.type_name()),
        });
    };
    if a != b {
        return Ok(a.cmp(&b));
    }
    Ok(match (lhs, rhs) {
        (Value::Number(x), Value::Number(y)) => {
            x.partial_cmp(y).unwrap_or(std::cmp::Ordering::Equal)
        }
        (Value::Text(x), Value::Text(y)) => x.to_lowercase().cmp(&y.to_lowercase()),
        (Value::Boolean(x), Value::Boolean(y)) => x.cmp(y),
        _ => std::cmp::Ordering::Equal,
    })
}

fn require_number(context: &str, value: &Value) -> Result<f64, EvaluationError> {
    value
        .as_number()
        .ok_or_else(|| EvaluationError::TypeMismatch {
            context: context.to_owned(),
            expected: "numero".to_owned(),
            received: value.type_name().to_owned(),
        })
}

fn require_boolean(context: &str, value: &Value) -> Result<bool, EvaluationError> {
    value
        .as_boolean()
        .ok_or_else(|| EvaluationError::TypeMismatch {
            context: context.to_owned(),
            expected: "booleano".to_owned(),
            received: value.type_name().to_owned(),
        })
}

fn finite(context: &str, value: f64, reason: &str) -> Result<Value, EvaluationError> {
    if value.is_finite() {
        Ok(Value::Number(value))
    } else {
        Err(EvaluationError::NonFiniteResult {
            context: context.to_owned(),
            reason: reason.to_owned(),
        })
    }
}
