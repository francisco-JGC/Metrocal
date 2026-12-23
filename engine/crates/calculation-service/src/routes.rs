//! Rutas HTTP del motor.

use std::sync::Arc;
use std::time::Duration;

use axum::Json;
use axum::extract::{Request, State};
use axum::http::{HeaderMap, StatusCode};
use axum::middleware::{self, Next};
use axum::response::{IntoResponse, Response};
use axum::routing::{get, post};
use axum::{Router, body::Body};
use calculation_core::{CompiledMethod, ExecutionLimits, evaluate};
use calculation_functions::{CATALOG_VERSION, StandardFunctions};
use calculation_trace::TraceRecorder;
use tower_http::limit::RequestBodyLimitLayer;
use tower_http::timeout::TimeoutLayer;
use tower_http::trace::TraceLayer;

use crate::config::Config;
use crate::dto::{
    EvaluateRequest, EvaluateResponse, FunctionDescription, HealthResponse, ProblemDetails,
    ValidateRequest, ValidateResponse,
};
use crate::versions;

/// Estado compartido entre las rutas.
#[derive(Debug, Clone)]
pub struct AppState {
    /// Configuracion del servicio.
    pub config: Arc<Config>,
}

/// Construye el enrutador completo.
pub fn router(config: Arc<Config>) -> Router {
    let state = AppState {
        config: Arc::clone(&config),
    };

    // Rutas publicas dentro de la red interna: sondas del orquestador.
    let probes = Router::new()
        .route("/healthz", get(healthz))
        .route("/readyz", get(readyz));

    // Rutas de negocio: exigen el token interno compartido.
    let protected = Router::new()
        .route("/v1/catalog/functions", get(function_catalog))
        .route("/v1/methods/validate", post(validate_method))
        .route("/v1/calculations/evaluate", post(evaluate_method))
        .layer(middleware::from_fn_with_state(
            state.clone(),
            require_internal_token,
        ));

    probes
        .merge(protected)
        .layer(TimeoutLayer::with_status_code(
            StatusCode::GATEWAY_TIMEOUT,
            config.request_timeout,
        ))
        .layer(RequestBodyLimitLayer::new(config.max_body_bytes))
        .layer(TraceLayer::new_for_http())
        .with_state(state)
}

/// Sonda de vida. No consulta dependencias.
async fn healthz() -> Json<HealthResponse> {
    Json(HealthResponse {
        status: "ok",
        service: "metrocal-engine",
        versions: versions(),
    })
}

/// Sonda de disponibilidad.
///
/// El motor no depende de la base de datos empresarial: comprueba unicamente
/// que el catalogo de funciones este cargado y que el nucleo responda.
async fn readyz() -> Response {
    use calculation_core::registry::FunctionRegistry;
    let catalog_size = StandardFunctions.catalog().len();
    if catalog_size == 0 {
        return problem(
            StatusCode::SERVICE_UNAVAILABLE,
            "catalogo_vacio",
            "el catalogo de funciones no esta disponible",
            None,
        );
    }
    Json(HealthResponse {
        status: "ok",
        service: "metrocal-engine",
        versions: versions(),
    })
    .into_response()
}

/// Catalogo de funciones autorizadas, consumido por el editor de formulas.
async fn function_catalog() -> Json<Vec<FunctionDescription>> {
    use calculation_core::registry::FunctionRegistry;
    // Las formas perezosas no viven en el catalogo porque el evaluador las
    // resuelve antes de llamar a ninguna funcion, pero el editor de formulas
    // debe ofrecerlas: para el metrologo son funciones como las demas.
    let mut catalog = vec![
        FunctionDescription {
            name: "si".to_owned(),
            min_args: 2,
            max_args: Some(3),
            description: "condicional; solo evalua la rama tomada".to_owned(),
        },
        FunctionDescription {
            name: "si_error".to_owned(),
            min_args: 2,
            max_args: Some(2),
            description: "usa la alternativa si la expresion falla, dejando \
                          constancia del error en las advertencias"
                .to_owned(),
        },
    ];
    catalog.extend(
        StandardFunctions
            .catalog()
            .into_iter()
            .map(|s| FunctionDescription {
                name: s.name.to_owned(),
                min_args: s.min_args,
                max_args: s.max_args,
                description: s.description.to_owned(),
            }),
    );
    Json(catalog)
}

/// Valida una definicion de metodo sin ejecutarla.
async fn validate_method(Json(request): Json<ValidateRequest>) -> Response {
    match CompiledMethod::compile(&request.method, &StandardFunctions) {
        Ok(compiled) => Json(ValidateResponse {
            valid: true,
            errors: Vec::new(),
            execution_order: compiled.order.clone(),
            required_inputs: compiled
                .required_inputs()
                .into_iter()
                .map(ToOwned::to_owned)
                .collect(),
            versions: versions(),
        })
        .into_response(),
        Err(errors) => Json(ValidateResponse {
            valid: false,
            errors,
            execution_order: Vec::new(),
            required_inputs: Vec::new(),
            versions: versions(),
        })
        .into_response(),
    }
}

/// Compila y ejecuta un metodo con las entradas recibidas.
async fn evaluate_method(
    State(state): State<AppState>,
    Json(request): Json<EvaluateRequest>,
) -> Response {
    let compiled = match CompiledMethod::compile(&request.method, &StandardFunctions) {
        Ok(compiled) => compiled,
        Err(errors) => {
            let mut body = ProblemDetails {
                kind: "https://metrocal.local/problems/definicion-invalida".to_owned(),
                title: "definicion_invalida".to_owned(),
                status: StatusCode::UNPROCESSABLE_ENTITY.as_u16(),
                detail: "la definicion del metodo no es valida".to_owned(),
                correlation_id: request.correlation_id.clone(),
                definition_errors: errors,
                evaluation_error: None,
            };
            body.definition_errors.truncate(100);
            return (StatusCode::UNPROCESSABLE_ENTITY, Json(body)).into_response();
        }
    };

    let mut recorder = TraceRecorder::new(
        &compiled.method_code,
        &compiled.version_id,
        calculation_core::CORE_VERSION,
        CATALOG_VERSION,
    );

    let limits = ExecutionLimits {
        max_nodes: state.config.max_nodes,
        ..ExecutionLimits::default()
    };

    match evaluate(
        &compiled,
        &request.inputs,
        &StandardFunctions,
        &mut recorder,
        limits,
    ) {
        Ok(outcome) => {
            let results = compiled
                .results()
                .into_iter()
                .filter_map(|name| {
                    outcome
                        .formatted
                        .get(name)
                        .map(|v| (name.to_owned(), v.clone()))
                })
                .collect();

            Json(EvaluateResponse {
                results,
                intermediate_values: outcome.values.clone(),
                warnings: outcome.warnings.clone(),
                provisional: outcome.provisional.iter().cloned().collect(),
                trace: recorder.finish(),
                evaluated_nodes: outcome.evaluated_nodes,
                versions: versions(),
            })
            .into_response()
        }
        Err(error) => {
            let body = ProblemDetails {
                kind: "https://metrocal.local/problems/error-de-calculo".to_owned(),
                title: "error_de_calculo".to_owned(),
                status: StatusCode::UNPROCESSABLE_ENTITY.as_u16(),
                detail: error.to_string(),
                correlation_id: request.correlation_id.clone(),
                definition_errors: Vec::new(),
                evaluation_error: Some(error),
            };
            (StatusCode::UNPROCESSABLE_ENTITY, Json(body)).into_response()
        }
    }
}

/// Exige el token interno compartido en las rutas de negocio.
///
/// La comparacion es de tiempo constante para no filtrar informacion por el
/// tiempo de respuesta. El token nunca se registra en los logs.
async fn require_internal_token(
    State(state): State<AppState>,
    request: Request<Body>,
    next: Next,
) -> Response {
    let presented = bearer_token(request.headers());
    let expected = state.config.internal_token.as_bytes();

    let authorized = presented
        .as_deref()
        .is_some_and(|token| constant_time_eq(token.as_bytes(), expected));

    if !authorized {
        return problem(
            StatusCode::UNAUTHORIZED,
            "no_autorizado",
            "se requiere el token interno del motor",
            None,
        );
    }
    next.run(request).await
}

fn bearer_token(headers: &HeaderMap) -> Option<String> {
    headers
        .get(axum::http::header::AUTHORIZATION)
        .and_then(|value| value.to_str().ok())
        .and_then(|value| value.strip_prefix("Bearer "))
        .map(str::to_owned)
}

/// Comparacion en tiempo constante respecto al contenido.
fn constant_time_eq(a: &[u8], b: &[u8]) -> bool {
    if a.len() != b.len() {
        return false;
    }
    let mut difference = 0u8;
    for (x, y) in a.iter().zip(b.iter()) {
        difference |= x ^ y;
    }
    difference == 0
}

fn problem(
    status: StatusCode,
    title: &str,
    detail: &str,
    correlation_id: Option<String>,
) -> Response {
    let body = ProblemDetails {
        kind: format!("https://metrocal.local/problems/{title}"),
        title: title.to_owned(),
        status: status.as_u16(),
        detail: detail.to_owned(),
        correlation_id,
        definition_errors: Vec::new(),
        evaluation_error: None,
    };
    (status, Json(body)).into_response()
}

/// Tiempo de espera por omision usado en las pruebas.
pub const DEFAULT_TIMEOUT: Duration = Duration::from_secs(30);
