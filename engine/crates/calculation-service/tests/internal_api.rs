//! Pruebas de la interfaz interna: autenticacion, validacion y ejecucion.

#![allow(
    clippy::panic,
    clippy::unwrap_used,
    clippy::expect_used,
    clippy::indexing_slicing,
    clippy::float_cmp
)]

use std::net::SocketAddr;
use std::sync::Arc;
use std::time::Duration;

use axum::body::Body;
use axum::http::{Request, StatusCode};
use calculation_service::config::Config;
use calculation_service::routes::router;
use tower::ServiceExt;

const TOKEN: &str = "token-de-prueba-con-mas-de-32-caracteres";

fn test_config() -> Arc<Config> {
    Arc::new(Config {
        address: SocketAddr::from(([127, 0, 0, 1], 0)),
        internal_token: TOKEN.to_owned(),
        request_timeout: Duration::from_secs(5),
        max_body_bytes: 1024 * 1024,
        max_nodes: 10_000,
    })
}

async fn send(request: Request<Body>) -> (StatusCode, serde_json::Value) {
    let response = router(test_config())
        .oneshot(request)
        .await
        .expect("respuesta");
    let status = response.status();
    let bytes = axum::body::to_bytes(response.into_body(), 4 * 1024 * 1024)
        .await
        .expect("cuerpo legible");
    let json = serde_json::from_slice(&bytes).unwrap_or(serde_json::Value::Null);
    (status, json)
}

fn authorized_post(path: &str, body: serde_json::Value) -> Request<Body> {
    Request::builder()
        .method("POST")
        .uri(path)
        .header("content-type", "application/json")
        .header("authorization", format!("Bearer {TOKEN}"))
        .body(Body::from(body.to_string()))
        .expect("solicitud valida")
}

fn sample_method() -> serde_json::Value {
    serde_json::json!({
        "method_code": "PRUEBA-01",
        "version_id": "v1",
        "variables": [
            { "name": "lectura", "role": "input", "data_type": "number", "unit": "g" },
            { "name": "patron", "role": "input", "data_type": "number", "unit": "g" },
            {
                "name": "error",
                "role": "result",
                "data_type": "number",
                "unit": "g",
                "formula": "lectura - patron"
            }
        ]
    })
}

#[tokio::test]
async fn the_liveness_probe_requires_no_token() {
    let request = Request::builder()
        .uri("/healthz")
        .body(Body::empty())
        .expect("solicitud");
    let (status, body) = send(request).await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(body["status"], "ok");
    assert_eq!(body["service"], "metrocal-engine");
}

#[tokio::test]
async fn the_readiness_probe_reports_the_versions() {
    let request = Request::builder()
        .uri("/readyz")
        .body(Body::empty())
        .expect("solicitud");
    let (status, body) = send(request).await;
    assert_eq!(status, StatusCode::OK);
    assert!(body["versions"]["functions"].is_string());
}

#[tokio::test]
async fn business_routes_require_the_internal_token() {
    let request = Request::builder()
        .uri("/v1/catalog/functions")
        .body(Body::empty())
        .expect("solicitud");
    let (status, body) = send(request).await;
    assert_eq!(status, StatusCode::UNAUTHORIZED);
    assert_eq!(body["title"], "no_autorizado");
}

#[tokio::test]
async fn rejects_an_incorrect_token() {
    let request = Request::builder()
        .uri("/v1/catalog/functions")
        .header(
            "authorization",
            "Bearer token-incorrecto-pero-largo-igual-1234",
        )
        .body(Body::empty())
        .expect("solicitud");
    let (status, _) = send(request).await;
    assert_eq!(status, StatusCode::UNAUTHORIZED);
}

#[tokio::test]
async fn publishes_the_function_catalog() {
    let request = Request::builder()
        .uri("/v1/catalog/functions")
        .header("authorization", format!("Bearer {TOKEN}"))
        .body(Body::empty())
        .expect("solicitud");
    let (status, body) = send(request).await;
    assert_eq!(status, StatusCode::OK);
    let names: Vec<&str> = body
        .as_array()
        .map(|a| a.iter().filter_map(|f| f["name"].as_str()).collect())
        .unwrap_or_default();
    assert!(names.contains(&"promedio"));
    assert!(names.contains(&"convertir"));
}

#[tokio::test]
async fn validates_a_correct_definition() {
    let request = authorized_post(
        "/v1/methods/validate",
        serde_json::json!({ "method": sample_method() }),
    );
    let (status, body) = send(request).await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(body["valid"], true);
    assert_eq!(body["execution_order"].as_array().map(Vec::len), Some(3));
}

#[tokio::test]
async fn reports_the_errors_of_an_invalid_definition() {
    let mut method = sample_method();
    method["variables"][2]["formula"] = serde_json::json!("lectura - inexistente");

    let request = authorized_post(
        "/v1/methods/validate",
        serde_json::json!({ "method": method }),
    );
    let (status, body) = send(request).await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(body["valid"], false);
    assert_eq!(body["errors"][0]["code"], "unresolved_reference");
}

#[tokio::test]
async fn evaluates_a_calculation_and_returns_the_trace() {
    let request = authorized_post(
        "/v1/calculations/evaluate",
        serde_json::json!({
            "method": sample_method(),
            "inputs": {
                "lectura": { "kind": "number", "value": 100.2 },
                "patron": { "kind": "number", "value": 100.0 }
            },
            "correlation_id": "corr-1"
        }),
    );
    let (status, body) = send(request).await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(body["results"]["error"]["kind"], "number");
    assert_eq!(body["trace"]["entries"].as_array().map(Vec::len), Some(3));
    assert!(body["versions"]["engine"].is_string());
}

#[tokio::test]
async fn a_calculation_error_returns_no_result() {
    let mut method = sample_method();
    method["variables"][2]["formula"] = serde_json::json!("lectura / patron");

    let request = authorized_post(
        "/v1/calculations/evaluate",
        serde_json::json!({
            "method": method,
            "inputs": {
                "lectura": { "kind": "number", "value": 1.0 },
                "patron": { "kind": "number", "value": 0.0 }
            }
        }),
    );
    let (status, body) = send(request).await;
    assert_eq!(status, StatusCode::UNPROCESSABLE_ENTITY);
    assert_eq!(body["title"], "error_de_calculo");
    assert_eq!(body["evaluation_error"]["code"], "division_by_zero");
}
