//! Interfaz interna del motor de calculo.
//!
//! Expone el nucleo matematico mediante HTTP **solo para la API de Go**. No
//! debe publicarse en Internet: escucha en la red interna de Docker y exige un
//! token compartido en todas las rutas de negocio.

#![deny(missing_docs)]
#![cfg_attr(
    test,
    allow(
        clippy::panic,
        clippy::unwrap_used,
        clippy::expect_used,
        clippy::indexing_slicing,
        clippy::float_cmp
    )
)]

pub mod config;
pub mod dto;
pub mod routes;

/// Version del servicio del motor.
pub const ENGINE_VERSION: &str = env!("CARGO_PKG_VERSION");

/// Construye el conjunto de versiones reportado en cada respuesta.
#[must_use]
pub fn versions() -> dto::Versions {
    dto::Versions {
        engine: ENGINE_VERSION.to_owned(),
        core: calculation_core::CORE_VERSION.to_owned(),
        functions: calculation_functions::CATALOG_VERSION.to_owned(),
    }
}
