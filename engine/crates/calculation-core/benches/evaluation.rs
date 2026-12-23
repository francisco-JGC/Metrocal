//! Benchmarks reproducibles del nucleo.
//!
//! Objetivo: vigilar regresiones de rendimiento entre versiones, NO publicar
//! cifras de marketing. Los resultados dependen de la maquina; solo son
//! comparables contra una ejecucion previa en el mismo equipo.
//!
//! Ejecucion: `cargo bench -p calculation-core`

#![allow(
    clippy::panic,
    clippy::unwrap_used,
    clippy::expect_used,
    clippy::indexing_slicing,
    clippy::float_cmp
)]

use calculation_core::error::EvaluationError;
use calculation_core::registry::{FunctionRegistry, FunctionSignature};
use calculation_core::{
    CompiledMethod, DataType, ExecutionLimits, MethodDefinition, NullObserver, NumericPolicy,
    Value, VariableDef, VariableRole, evaluate,
};
use criterion::{BenchmarkId, Criterion, criterion_group, criterion_main};
use indexmap::IndexMap;
use std::hint::black_box;

struct EmptyRegistry;

impl FunctionRegistry for EmptyRegistry {
    fn signature(&self, _name: &str) -> Option<&FunctionSignature> {
        None
    }
    fn call(
        &self,
        name: &str,
        _args: &[Value],
        call: &calculation_core::registry::CallContext<'_>,
    ) -> Result<Value, EvaluationError> {
        let context = call.variable;
        Err(EvaluationError::DomainError {
            context: context.to_owned(),
            function: name.to_owned(),
            detail: "catalogo vacio".to_owned(),
        })
    }
    fn catalog(&self) -> Vec<FunctionSignature> {
        Vec::new()
    }
    fn version(&self) -> &str {
        "bench"
    }
}

/// Cadena de `n` variables intermedias encadenadas sobre una entrada.
fn chain(n: usize) -> MethodDefinition {
    let mut variables = vec![VariableDef {
        name: "entrada".to_owned(),
        role: VariableRole::Input,
        data_type: DataType::Number,
        unit: None,
        formula: None,
        constant_value: None,
        required: true,
        policy: None,
        provenance: None,
        description: None,
        pending_approval: false,
        technical_id: None,
    }];

    for i in 0..n {
        let previous = if i == 0 {
            "entrada".to_owned()
        } else {
            format!("paso_{}", i - 1)
        };
        variables.push(VariableDef {
            name: format!("paso_{i}"),
            role: if i + 1 == n {
                VariableRole::Result
            } else {
                VariableRole::Intermediate
            },
            data_type: DataType::Number,
            unit: None,
            formula: Some(format!("{previous} * 1.000001 + 0.5")),
            constant_value: None,
            required: true,
            policy: None,
            provenance: None,
            description: None,
            pending_approval: false,
            technical_id: None,
        });
    }

    MethodDefinition {
        method_code: "BENCH".to_owned(),
        version_id: "v1".to_owned(),
        policy: NumericPolicy::default(),
        variables,
        reference_tables: Vec::new(),
        blocks: Vec::new(),
    }
}

fn bench_compilation(c: &mut Criterion) {
    let mut group = c.benchmark_group("compilacion");
    for size in [10usize, 100, 500] {
        let definition = chain(size);
        group.bench_with_input(BenchmarkId::from_parameter(size), &definition, |b, def| {
            b.iter(|| {
                let compiled = CompiledMethod::compile(def, &EmptyRegistry);
                let _ = black_box(compiled.is_ok());
            });
        });
    }
    group.finish();
}

fn bench_execution(c: &mut Criterion) {
    let mut group = c.benchmark_group("ejecucion");
    for size in [10usize, 100, 500] {
        let definition = chain(size);
        let Ok(compiled) = CompiledMethod::compile(&definition, &EmptyRegistry) else {
            continue;
        };
        let inputs: IndexMap<String, Value> = [("entrada".to_owned(), Value::Number(1.0))]
            .into_iter()
            .collect();

        group.bench_with_input(BenchmarkId::from_parameter(size), &compiled, |b, method| {
            b.iter(|| {
                let outcome = evaluate(
                    method,
                    &inputs,
                    &EmptyRegistry,
                    &mut NullObserver,
                    ExecutionLimits::default(),
                );
                let _ = black_box(outcome.is_ok());
            });
        });
    }
    group.finish();
}

criterion_group!(benches, bench_compilation, bench_execution);
criterion_main!(benches);
