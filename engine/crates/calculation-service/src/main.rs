//! Punto de entrada del servicio interno del motor de calculo.

use std::sync::Arc;

use calculation_service::config::Config;
use calculation_service::routes::router;
use tokio::net::TcpListener;
use tokio::signal;
use tracing_subscriber::EnvFilter;

#[tokio::main]
async fn main() -> Result<(), Box<dyn std::error::Error>> {
    // Sonda invocable desde Docker: la imagen final no incluye `curl` ni shell,
    // asi que el propio binario sabe comprobarse a si mismo.
    if std::env::args().any(|arg| arg == "--health-check") {
        return health_check().await;
    }

    tracing_subscriber::fmt()
        .json()
        .with_env_filter(
            EnvFilter::try_from_env("LOG_LEVEL").unwrap_or_else(|_| EnvFilter::new("info")),
        )
        .init();

    let config = Arc::new(Config::from_env()?);
    let listener = TcpListener::bind(config.address).await?;

    tracing::info!(
        address = %config.address,
        engine = calculation_service::ENGINE_VERSION,
        "motor de calculo escuchando en la red interna"
    );

    axum::serve(listener, router(Arc::clone(&config)))
        .with_graceful_shutdown(shutdown_signal())
        .await?;

    tracing::info!("motor de calculo detenido de forma ordenada");
    Ok(())
}

/// Comprueba la sonda local de disponibilidad y devuelve el codigo adecuado.
async fn health_check() -> Result<(), Box<dyn std::error::Error>> {
    use tokio::io::{AsyncReadExt, AsyncWriteExt};

    let port = std::env::var("ENGINE_PORT").unwrap_or_else(|_| "9090".to_owned());
    let mut stream = tokio::net::TcpStream::connect(format!("127.0.0.1:{port}")).await?;
    stream
        .write_all(b"GET /readyz HTTP/1.1\r\nHost: localhost\r\nConnection: close\r\n\r\n")
        .await?;

    let mut response = String::new();
    stream.read_to_string(&mut response).await?;

    if response.starts_with("HTTP/1.1 200") {
        Ok(())
    } else {
        Err("la sonda de disponibilidad no devolvio 200".into())
    }
}

/// Espera SIGINT o SIGTERM para un apagado ordenado.
async fn shutdown_signal() {
    let ctrl_c = async {
        let _ = signal::ctrl_c().await;
    };

    #[cfg(unix)]
    let terminate = async {
        match signal::unix::signal(signal::unix::SignalKind::terminate()) {
            Ok(mut stream) => {
                stream.recv().await;
            }
            Err(error) => tracing::error!(%error, "no fue posible registrar SIGTERM"),
        }
    };

    #[cfg(not(unix))]
    let terminate = std::future::pending::<()>();

    tokio::select! {
        () = ctrl_c => {},
        () = terminate => {},
    }
}
