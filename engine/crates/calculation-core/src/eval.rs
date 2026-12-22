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
use indexmap::IndexMap;

use crate::error::{EvaluationError, Warning};
use crate::method::{DataType, VariableRole};
use crate::plan::{CompiledMethod, CompiledStep};
use crate::policy::NumericPolicy;
use crate::registry::FunctionRegistry;
use crate::value::Value;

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
}

impl ExecutionOutcome {
    /// Valor sin formatear de una variable.
    #[must_use]
    pub fn value(&self, name: &str) -> Option<&Value> {
        self.values.get(name)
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

        let raw = compute_step(step, inputs, &state, registry, &mut warnings, &mut budget)?;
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

    Ok(ExecutionOutcome {
        values: state,
        formatted,
        warnings,
        evaluated_nodes: budget.used,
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

fn compute_step(
    step: &CompiledStep,
    inputs: &IndexMap<String, Value>,
    state: &IndexMap<String, Value>,
    registry: &dyn FunctionRegistry,
    warnings: &mut Vec<Warning>,
    budget: &mut NodeBudget,
) -> Result<Value, EvaluationError> {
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
            let value = eval_expr(expression, &step.name, state, registry, warnings, budget)?;
            if let Value::Number(n) = value {
                return Ok(Value::Number(step.policy.apply_intermediate(n)));
            }
            Ok(value)
        }
    }
}

fn publish(value: &Value, policy: &NumericPolicy) -> Value {
    match value {
        Value::Number(n) => Value::Number(policy.apply_output(*n)),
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

fn eval_expr(
    expression: &Expr,
    context: &str,
    state: &IndexMap<String, Value>,
    registry: &dyn FunctionRegistry,
    warnings: &mut Vec<Warning>,
    budget: &mut NodeBudget,
) -> Result<Value, EvaluationError> {
    budget.consume()?;

    match expression {
        Expr::Number { value, .. } => Ok(Value::Number(*value)),
        Expr::Text { value, .. } => Ok(Value::Text(value.clone())),
        Expr::Boolean { value, .. } => Ok(Value::Boolean(*value)),
        Expr::Variable { name, .. } => Ok(state.get(name).cloned().unwrap_or(Value::Missing)),
        Expr::Call { name, args, .. } => {
            let mut evaluated = Vec::with_capacity(args.len());
            for arg in args {
                evaluated.push(eval_expr(arg, context, state, registry, warnings, budget)?);
            }
            registry.call(name, &evaluated, context)
        }
        Expr::Unary { op, operand, .. } => {
            let value = eval_expr(operand, context, state, registry, warnings, budget)?;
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
            let lhs = eval_expr(left, context, state, registry, warnings, budget)?;
            let rhs = eval_expr(right, context, state, registry, warnings, budget)?;
            if lhs.is_absent() {
                warn_absent(context, &lhs, warnings);
                return Ok(lhs);
            }
            if rhs.is_absent() {
                warn_absent(context, &rhs, warnings);
                return Ok(rhs);
            }
            apply_binary(*op, context, &lhs, &rhs)
        }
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
            let a = require_number(context, lhs)?;
            let b = require_number(context, rhs)?;
            let result = match op {
                BinaryOp::Less => a < b,
                BinaryOp::LessOrEqual => a <= b,
                BinaryOp::Greater => a > b,
                _ => a >= b,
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
        _ => false,
    }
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
