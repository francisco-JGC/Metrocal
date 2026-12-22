//! Configuracion del servicio, tomada del entorno.

use std::net::SocketAddr;
use std::time::Duration;

/// Configuracion efectiva del servicio interno.
#[derive(Debug, Clone)]
pub struct Config {
    /// Direccion de escucha.
    pub address: SocketAddr,
    /// Token compartido exigido en la interfaz interna.
    pub internal_token: String,
    /// Tiempo maximo de una solicitud.
    pub request_timeout: Duration,
    /// Tamano maximo del cuerpo de una solicitud, en bytes.
    pub max_body_bytes: usize,
    /// Numero maximo de nodos evaluados por solicitud.
    pub max_nodes: usize,
}

/// Error de configuracion.
#[derive(Debug, thiserror::Error)]
pub enum ConfigError {
    /// Falta una variable obligatoria.
    #[error("falta la variable de entorno obligatoria `{0}`")]
    Missing(&'static str),
    /// Valor invalido.
    #[error("valor invalido para `{name}`: {reason}")]
    Invalid {
        /// Variable afectada.
        name: &'static str,
        /// Motivo.
        reason: String,
    },
}

impl Config {
    /// Lee la configuracion del entorno.
    ///
    /// El token interno es obligatorio: el servicio no arranca sin el, para
    /// impedir que quede expuesto sin autenticacion por descuido.
    pub fn from_env() -> Result<Self, ConfigError> {
        let host = std::env::var("ENGINE_HOST").unwrap_or_else(|_| "0.0.0.0".to_owned());
        let port = std::env::var("ENGINE_PORT").unwrap_or_else(|_| "9090".to_owned());
        let address = format!("{host}:{port}")
            .parse::<SocketAddr>()
            .map_err(|e| ConfigError::Invalid {
                name: "ENGINE_HOST/ENGINE_PORT",
                reason: e.to_string(),
            })?;

        let internal_token = std::env::var("ENGINE_INTERNAL_TOKEN")
            .map_err(|_| ConfigError::Missing("ENGINE_INTERNAL_TOKEN"))?;
        if internal_token.len() < 32 {
            return Err(ConfigError::Invalid {
                name: "ENGINE_INTERNAL_TOKEN",
                reason: "debe tener al menos 32 caracteres".to_owned(),
            });
        }

        let timeout_ms = parse_env("ENGINE_MAX_EXECUTION_MS", 5_000)?;
        let max_nodes = parse_env("ENGINE_MAX_NODES", 50_000)?;

        Ok(Self {
            address,
            internal_token,
            request_timeout: Duration::from_millis(timeout_ms as u64),
            max_body_bytes: 2 * 1024 * 1024,
            max_nodes,
        })
    }
}

fn parse_env(name: &'static str, default: usize) -> Result<usize, ConfigError> {
    match std::env::var(name) {
        Err(_) => Ok(default),
        Ok(raw) => raw
            .parse()
            .map_err(|e: std::num::ParseIntError| ConfigError::Invalid {
                name,
                reason: e.to_string(),
            }),
    }
}
