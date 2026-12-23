//! Pruebas de integracion del nucleo: compilacion + ejecucion.

#![allow(
    clippy::panic,
    clippy::unwrap_used,
    clippy::expect_used,
    clippy::indexing_slicing,
    clippy::float_cmp
)]

use calculation_core::{
    CompiledMethod, DataType, ExecutionLimits, MethodDefinition, NullObserver, NumericPolicy,
    Precision, RoundingMode, Value, VariableDef, VariableRole, error::DefinitionError,
    error::EvaluationError, evaluate, registry::FunctionRegistry, registry::FunctionSignature,
};
use calculation_functions::StandardFunctions;
use indexmap::IndexMap;

/// Catalogo minimo de prueba: el nucleo no depende de `calculation-functions`.
struct TestRegistry;

const SIGNATURES: &[FunctionSignature] = &[FunctionSignature {
    name: "maximo",
    min_args: 2,
    max_args: Some(2),
    description: "mayor de dos numeros",
}];

impl FunctionRegistry for TestRegistry {
    fn signature(&self, name: &str) -> Option<&FunctionSignature> {
        SIGNATURES.iter().find(|s| s.name == name)
    }

    fn call(
        &self,
        name: &str,
        args: &[Value],
        call: &calculation_core::registry::CallContext<'_>,
    ) -> Result<Value, EvaluationError> {
        let context = call.variable;
        match (name, args) {
            ("maximo", [Value::Number(a), Value::Number(b)]) => Ok(Value::Number(a.max(*b))),
            _ => Err(EvaluationError::TypeMismatch {
                context: context.to_owned(),
                expected: "dos numeros".to_owned(),
                received: args.len().to_string(),
            }),
        }
    }

    fn catalog(&self) -> Vec<FunctionSignature> {
        SIGNATURES.to_vec()
    }

    fn version(&self) -> &str {
        "test-1"
    }
}

fn variable(name: &str, role: VariableRole, formula: Option<&str>) -> VariableDef {
    VariableDef {
        name: name.to_owned(),
        role,
        data_type: DataType::Number,
        unit: None,
        formula: formula.map(ToOwned::to_owned),
        constant_value: None,
        required: true,
        policy: None,
        provenance: None,
        description: None,
        pending_approval: false,
        technical_id: None,
    }
}

fn method(variables: Vec<VariableDef>) -> MethodDefinition {
    MethodDefinition {
        method_code: "PRUEBA-01".to_owned(),
        version_id: "v1".to_owned(),
        policy: NumericPolicy::default(),
        variables,
        reference_tables: Vec::new(),
    }
}

fn inputs(pairs: &[(&str, f64)]) -> IndexMap<String, Value> {
    pairs
        .iter()
        .map(|(k, v)| ((*k).to_owned(), Value::Number(*v)))
        .collect()
}

fn compile(definition: &MethodDefinition) -> CompiledMethod {
    match CompiledMethod::compile(definition, &TestRegistry) {
        Ok(compiled) => compiled,
        Err(errors) => panic!("la definicion deberia compilar: {errors:?}"),
    }
}

#[test]
fn runs_a_simple_method_in_topological_order() {
    let definition = method(vec![
        variable(
            "desviacion",
            VariableRole::Result,
            Some("lectura - referencia"),
        ),
        variable("lectura", VariableRole::Input, None),
        variable("referencia", VariableRole::Input, None),
    ]);
    let compiled = compile(&definition);

    // El orden de ejecucion resuelve las entradas antes que el resultado.
    assert_eq!(
        compiled.order.last().map(String::as_str),
        Some("desviacion")
    );

    let outcome = evaluate(
        &compiled,
        &inputs(&[("lectura", 10.5), ("referencia", 10.0)]),
        &TestRegistry,
        &mut NullObserver,
        ExecutionLimits::default(),
    )
    .expect("ejecucion valida");

    assert_eq!(outcome.value("desviacion"), Some(&Value::Number(0.5)));
}

#[test]
fn does_not_round_intermediate_results_by_default() {
    let definition = method(vec![
        variable("a", VariableRole::Input, None),
        variable("intermedio", VariableRole::Intermediate, Some("a / 3")),
        variable("final", VariableRole::Result, Some("intermedio * 3")),
    ]);
    let compiled = compile(&definition);
    let outcome = evaluate(
        &compiled,
        &inputs(&[("a", 1.0)]),
        &TestRegistry,
        &mut NullObserver,
        ExecutionLimits::default(),
    )
    .expect("ejecucion valida");

    // 1/3*3 en binary64 vuelve exactamente a 1.0; con redondeo intermedio no lo haria.
    assert_eq!(outcome.value("final"), Some(&Value::Number(1.0)));
    assert_eq!(outcome.value("intermedio"), Some(&Value::Number(1.0 / 3.0)));
}

#[test]
fn keeps_the_raw_value_alongside_the_published_one() {
    let mut definition = method(vec![
        variable("a", VariableRole::Input, None),
        variable("resultado", VariableRole::Result, Some("a / 3")),
    ]);
    if let Some(v) = definition.variables.get_mut(1) {
        v.policy = Some(NumericPolicy {
            id: "tres-decimales-v1".to_owned(),
            output_rounding: RoundingMode::HalfAwayFromZero,
            output_precision: Some(Precision::DecimalPlaces { places: 3 }),
            ..NumericPolicy::default()
        });
    }
    let compiled = compile(&definition);
    let outcome = evaluate(
        &compiled,
        &inputs(&[("a", 1.0)]),
        &TestRegistry,
        &mut NullObserver,
        ExecutionLimits::default(),
    )
    .expect("ejecucion valida");

    assert_eq!(
        outcome.values.get("resultado"),
        Some(&Value::Number(1.0 / 3.0))
    );
    assert_eq!(
        outcome.formatted.get("resultado"),
        Some(&Value::Number(0.333))
    );
}

#[test]
fn division_by_zero_is_an_error_not_a_value() {
    let definition = method(vec![
        variable("a", VariableRole::Input, None),
        variable("b", VariableRole::Input, None),
        variable("r", VariableRole::Result, Some("a / b")),
    ]);
    let compiled = compile(&definition);
    let error = evaluate(
        &compiled,
        &inputs(&[("a", 1.0), ("b", 0.0)]),
        &TestRegistry,
        &mut NullObserver,
        ExecutionLimits::default(),
    )
    .expect_err("debe fallar");

    assert!(matches!(error, EvaluationError::DivisionByZero { .. }));
}

#[test]
fn missing_data_does_not_become_zero() {
    let mut definition = method(vec![
        variable("a", VariableRole::Input, None),
        variable("b", VariableRole::Input, None),
        variable("suma", VariableRole::Result, Some("a + b")),
    ]);
    if let Some(v) = definition.variables.get_mut(1) {
        v.required = false;
    }
    let compiled = compile(&definition);
    let outcome = evaluate(
        &compiled,
        &inputs(&[("a", 5.0)]),
        &TestRegistry,
        &mut NullObserver,
        ExecutionLimits::default(),
    )
    .expect("ejecucion valida");

    assert_eq!(outcome.value("suma"), Some(&Value::Missing));
    assert!(
        outcome
            .warnings
            .iter()
            .any(|w| w.code == "valor_ausente_propagado")
    );
}

#[test]
fn requires_mandatory_inputs() {
    let definition = method(vec![
        variable("a", VariableRole::Input, None),
        variable("r", VariableRole::Result, Some("a * 2")),
    ]);
    let compiled = compile(&definition);
    let error = evaluate(
        &compiled,
        &IndexMap::new(),
        &TestRegistry,
        &mut NullObserver,
        ExecutionLimits::default(),
    )
    .expect_err("debe fallar");

    assert_eq!(
        error,
        EvaluationError::MissingInput {
            name: "a".to_owned()
        }
    );
}

#[test]
fn rejects_unresolved_references_and_unauthorized_functions() {
    let definition = method(vec![
        variable("a", VariableRole::Input, None),
        variable("r", VariableRole::Result, Some("inexistente + sistema(a)")),
    ]);
    let errors = CompiledMethod::compile(&definition, &TestRegistry).expect_err("debe fallar");

    assert!(
        errors
            .iter()
            .any(|e| matches!(e, DefinitionError::UnresolvedReference { .. }))
    );
    assert!(
        errors
            .iter()
            .any(|e| matches!(e, DefinitionError::UnknownFunction { .. }))
    );
}

#[test]
fn rejects_excel_cell_shaped_identifiers() {
    let definition = method(vec![variable("B23", VariableRole::Input, None)]);
    let errors = CompiledMethod::compile(&definition, &TestRegistry).expect_err("debe fallar");
    assert!(
        errors
            .iter()
            .any(|e| matches!(e, DefinitionError::InvalidIdentifier { .. }))
    );
}

#[test]
fn rejects_circular_dependencies() {
    let definition = method(vec![
        variable("a", VariableRole::Intermediate, Some("b + 1")),
        variable("b", VariableRole::Intermediate, Some("a + 1")),
    ]);
    let errors = CompiledMethod::compile(&definition, &TestRegistry).expect_err("debe fallar");
    assert!(
        errors
            .iter()
            .any(|e| matches!(e, DefinitionError::CircularDependency { .. }))
    );
}

#[test]
fn validates_function_arity() {
    let definition = method(vec![
        variable("a", VariableRole::Input, None),
        variable("r", VariableRole::Result, Some("maximo(a)")),
    ]);
    let errors = CompiledMethod::compile(&definition, &TestRegistry).expect_err("debe fallar");
    assert!(
        errors
            .iter()
            .any(|e| matches!(e, DefinitionError::ArityMismatch { .. }))
    );
}

#[test]
fn execution_is_reproducible() {
    let definition = method(vec![
        variable("a", VariableRole::Input, None),
        variable("b", VariableRole::Input, None),
        variable(
            "r",
            VariableRole::Result,
            Some("maximo(a, b) * 1.000001 - a / 7"),
        ),
    ]);
    let compiled = compile(&definition);
    let data = inputs(&[("a", 1.234_567_89), ("b", 9.876_543_21)]);

    let first = evaluate(
        &compiled,
        &data,
        &TestRegistry,
        &mut NullObserver,
        ExecutionLimits::default(),
    )
    .expect("valida");
    for _ in 0..50 {
        let again = evaluate(
            &compiled,
            &data,
            &TestRegistry,
            &mut NullObserver,
            ExecutionLimits::default(),
        )
        .expect("valida");
        assert_eq!(first.values, again.values);
    }
}

#[test]
fn enforces_execution_limits() {
    let definition = method(vec![
        variable("a", VariableRole::Input, None),
        variable("r", VariableRole::Result, Some("a + a + a + a + a")),
    ]);
    let compiled = compile(&definition);
    let error = evaluate(
        &compiled,
        &inputs(&[("a", 1.0)]),
        &TestRegistry,
        &mut NullObserver,
        ExecutionLimits {
            max_steps: 10,
            max_nodes: 3,
        },
    )
    .expect_err("debe agotar el presupuesto");

    assert!(matches!(error, EvaluationError::ExecutionLimit { .. }));
}

// ---------------------------------------------------------------------------
// Formas perezosas y tablas de referencia (fase 2)
// ---------------------------------------------------------------------------

use calculation_core::table::{ReferenceTable, TableColumn};

fn method_with_tables(
    variables: Vec<VariableDef>,
    tables: Vec<ReferenceTable>,
) -> MethodDefinition {
    MethodDefinition {
        method_code: "PRUEBA-01".to_owned(),
        version_id: "v1".to_owned(),
        policy: NumericPolicy::default(),
        variables,
        reference_tables: tables,
    }
}

fn patterns_table() -> ReferenceTable {
    ReferenceTable {
        name: "patrones".to_owned(),
        version_id: "tabla-v1".to_owned(),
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
fn the_conditional_does_not_evaluate_the_branch_it_does_not_take() {
    // Sin evaluacion perezosa, la division por cero de la rama falsa
    // abortaria el calculo aunque nunca se tome.
    let definition = method(vec![
        variable("a", VariableRole::Input, None),
        variable("r", VariableRole::Result, Some("si(a > 0, a * 2, a / 0)")),
    ]);
    let compiled = compile(&definition);
    let outcome = evaluate(
        &compiled,
        &inputs(&[("a", 5.0)]),
        &TestRegistry,
        &mut NullObserver,
        ExecutionLimits::default(),
    )
    .expect("la rama falsa no debe evaluarse");

    assert_eq!(outcome.value("r"), Some(&Value::Number(10.0)));
}

#[test]
fn a_conditional_without_a_false_branch_yields_not_applicable() {
    let definition = method(vec![
        variable("a", VariableRole::Input, None),
        variable("r", VariableRole::Result, Some("si(a > 100, a)")),
    ]);
    let compiled = compile(&definition);
    let outcome = evaluate(
        &compiled,
        &inputs(&[("a", 5.0)]),
        &TestRegistry,
        &mut NullObserver,
        ExecutionLimits::default(),
    )
    .expect("valida");

    // No es cero ni vacio: la operacion no aplica.
    assert_eq!(outcome.value("r"), Some(&Value::NotApplicable));
}

#[test]
fn captured_errors_are_recorded_not_silenced() {
    let definition = method(vec![
        variable("a", VariableRole::Input, None),
        variable("r", VariableRole::Result, Some("si_error(a / 0, -1)")),
    ]);
    let compiled = compile(&definition);
    let outcome = evaluate(
        &compiled,
        &inputs(&[("a", 5.0)]),
        &TestRegistry,
        &mut NullObserver,
        ExecutionLimits::default(),
    )
    .expect("el error se captura");

    assert_eq!(outcome.value("r"), Some(&Value::Number(-1.0)));
    // A diferencia de IFERROR en Excel, queda constancia del error.
    assert!(outcome.warnings.iter().any(|w| w.code == "error_capturado"));
}

#[test]
fn a_pending_rule_marks_its_dependents_as_provisional() {
    let mut definition = method(vec![
        variable("a", VariableRole::Input, None),
        variable("intermedio", VariableRole::Intermediate, Some("a * 2")),
        variable("final", VariableRole::Result, Some("intermedio + 1")),
    ]);
    if let Some(v) = definition.variables.get_mut(1) {
        v.pending_approval = true;
    }
    let compiled = compile(&definition);
    let outcome = evaluate(
        &compiled,
        &inputs(&[("a", 3.0)]),
        &TestRegistry,
        &mut NullObserver,
        ExecutionLimits::default(),
    )
    .expect("valida");

    // El calculo se hace y se muestra, pero se marca lo que esta contaminado.
    assert_eq!(outcome.value("final"), Some(&Value::Number(7.0)));
    assert!(outcome.has_provisional_results());
    assert!(outcome.provisional.contains("intermedio"));
    assert!(outcome.provisional.contains("final"));
    assert!(!outcome.provisional.contains("a"));
}

#[test]
fn an_exact_lookup_returns_the_requested_column() {
    let definition = method_with_tables(
        vec![
            VariableDef {
                name: "codigo".to_owned(),
                role: VariableRole::Input,
                data_type: DataType::Text,
                unit: None,
                formula: None,
                constant_value: None,
                required: true,
                policy: None,
                provenance: None,
                description: None,
                pending_approval: false,
                technical_id: None,
            },
            variable(
                "masa",
                VariableRole::Result,
                Some("buscar_v(codigo, \"patrones\", 2, verdadero)"),
            ),
        ],
        vec![patterns_table()],
    );
    let compiled = match CompiledMethod::compile(&definition, &StandardFunctions) {
        Ok(c) => c,
        Err(errors) => panic!("deberia compilar: {errors:?}"),
    };
    let data: IndexMap<String, Value> = [("codigo".to_owned(), Value::Text("P-2".into()))]
        .into_iter()
        .collect();

    let outcome = evaluate(
        &compiled,
        &data,
        &StandardFunctions,
        &mut NullObserver,
        ExecutionLimits::default(),
    )
    .expect("valida");

    assert_eq!(outcome.value("masa"), Some(&Value::Number(500.0)));
}

#[test]
fn a_key_that_is_not_found_is_not_applicable_not_an_error() {
    let definition = method_with_tables(
        vec![
            VariableDef {
                name: "codigo".to_owned(),
                role: VariableRole::Input,
                data_type: DataType::Text,
                unit: None,
                formula: None,
                constant_value: None,
                required: true,
                policy: None,
                provenance: None,
                description: None,
                pending_approval: false,
                technical_id: None,
            },
            variable(
                "masa",
                VariableRole::Result,
                Some("buscar_v(codigo, \"patrones\", 2, verdadero)"),
            ),
        ],
        vec![patterns_table()],
    );
    let compiled = match CompiledMethod::compile(&definition, &StandardFunctions) {
        Ok(c) => c,
        Err(errors) => panic!("deberia compilar: {errors:?}"),
    };
    let data: IndexMap<String, Value> = [("codigo".to_owned(), Value::Text("INEXISTENTE".into()))]
        .into_iter()
        .collect();

    let outcome = evaluate(
        &compiled,
        &data,
        &StandardFunctions,
        &mut NullObserver,
        ExecutionLimits::default(),
    )
    .expect("valida");

    assert_eq!(outcome.value("masa"), Some(&Value::NotApplicable));
}
