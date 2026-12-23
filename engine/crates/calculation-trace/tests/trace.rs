//! La traza debe permitir reconstruir el calculo sin leer el codigo fuente.

#![allow(
    clippy::panic,
    clippy::unwrap_used,
    clippy::expect_used,
    clippy::indexing_slicing,
    clippy::float_cmp
)]

use calculation_core::{
    CompiledMethod, DataType, ExecutionLimits, MethodDefinition, NumericPolicy, Value, VariableDef,
    VariableRole, evaluate,
};
use calculation_functions::{CATALOG_VERSION, StandardFunctions};
use calculation_trace::TraceRecorder;
use indexmap::IndexMap;

fn variable(
    name: &str,
    role: VariableRole,
    formula: Option<&str>,
    unit: Option<&str>,
) -> VariableDef {
    VariableDef {
        name: name.to_owned(),
        role,
        data_type: DataType::Number,
        unit: unit.map(ToOwned::to_owned),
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

#[test]
fn records_each_step_with_its_value_substitution() {
    let definition = MethodDefinition {
        method_code: "PRUEBA-01".to_owned(),
        version_id: "v1".to_owned(),
        reference_tables: Vec::new(),
        policy: NumericPolicy::default(),
        blocks: Vec::new(),
        variables: vec![
            variable("lectura", VariableRole::Input, None, Some("g")),
            variable("patron", VariableRole::Input, None, Some("g")),
            variable(
                "error",
                VariableRole::Result,
                Some("lectura - patron"),
                Some("g"),
            ),
        ],
    };

    let compiled = match CompiledMethod::compile(&definition, &StandardFunctions) {
        Ok(c) => c,
        Err(errors) => panic!("deberia compilar: {errors:?}"),
    };

    let inputs: IndexMap<String, Value> = [
        ("lectura".to_owned(), Value::Number(100.2)),
        ("patron".to_owned(), Value::Number(100.0)),
    ]
    .into_iter()
    .collect();

    let mut recorder = TraceRecorder::new(
        &compiled.method_code,
        &compiled.version_id,
        calculation_core::CORE_VERSION,
        CATALOG_VERSION,
    );

    let outcome = evaluate(
        &compiled,
        &inputs,
        &StandardFunctions,
        &mut recorder,
        ExecutionLimits::default(),
    )
    .expect("ejecucion valida");

    let trace = recorder.finish();
    assert_eq!(trace.entries.len(), 3);

    let error_entry = trace
        .entries
        .iter()
        .find(|e| e.variable == "error")
        .expect("la traza debe incluir el resultado");

    assert_eq!(error_entry.expression.as_deref(), Some("lectura - patron"));
    assert_eq!(error_entry.substituted.as_deref(), Some("100.2 - 100"));
    assert_eq!(error_entry.unit.as_deref(), Some("g"));
    assert_eq!(error_entry.inputs.len(), 2);
    assert_eq!(error_entry.raw_value, outcome.values["error"]);

    // La traza es serializable y conserva las versiones de la ejecucion.
    let json = serde_json::to_value(&trace).expect("serializable");
    assert_eq!(json["functions_version"], CATALOG_VERSION);
    assert_eq!(json["method_version_id"], "v1");
}
