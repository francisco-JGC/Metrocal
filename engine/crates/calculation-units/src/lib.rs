//! Unidades y conversiones del motor de calculo.
//!
//! Alcance de la fase 0: catalogo base de unidades del SI y conversiones
//! afines (factor y desplazamiento) declaradas de forma explicita.
//!
//! Reglas:
//! - Una conversion solo es valida entre unidades de la **misma dimension**.
//! - Los factores son constantes exactas definidas por el SI. Este crate NO
//!   contiene reglas metrologicas de Metrocal: esas viven en la definicion
//!   versionada de cada metodo.
//! - Las conversiones se aplican en `f64` (IEEE 754 binary64) y se registran en
//!   la traza cuando alteran un valor.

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

use std::fmt;

use serde::{Deserialize, Serialize};
use thiserror::Error;

/// Dimension fisica de una magnitud.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Dimension {
    /// Magnitud sin dimension (razones, conteos, factores).
    Dimensionless,
    /// Masa.
    Mass,
    /// Longitud.
    Length,
    /// Tiempo.
    Time,
    /// Temperatura termodinamica.
    Temperature,
    /// Presion.
    Pressure,
    /// Fraccion relativa expresada en porcentaje.
    Ratio,
}

/// Definicion de una unidad: `valor_base = valor * factor + offset`.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct UnitDef {
    /// Simbolo canonico, por ejemplo `kg`.
    pub symbol: &'static str,
    /// Dimension a la que pertenece.
    pub dimension: Dimension,
    /// Factor multiplicativo hacia la unidad base de la dimension.
    pub factor: f64,
    /// Desplazamiento aditivo hacia la unidad base (solo temperatura).
    pub offset: f64,
}

/// Catalogo base de unidades reconocidas por el motor.
///
/// Toda unidad adicional requerida por un metodo debe incorporarse aqui con
/// evidencia documental y pruebas de regresion; no se aceptan unidades
/// definidas ad hoc por el usuario en la fase actual.
pub const CATALOG: &[UnitDef] = &[
    UnitDef {
        symbol: "1",
        dimension: Dimension::Dimensionless,
        factor: 1.0,
        offset: 0.0,
    },
    UnitDef {
        symbol: "%",
        dimension: Dimension::Ratio,
        factor: 1.0,
        offset: 0.0,
    },
    // Masa (base: kg)
    UnitDef {
        symbol: "kg",
        dimension: Dimension::Mass,
        factor: 1.0,
        offset: 0.0,
    },
    UnitDef {
        symbol: "g",
        dimension: Dimension::Mass,
        factor: 1e-3,
        offset: 0.0,
    },
    UnitDef {
        symbol: "mg",
        dimension: Dimension::Mass,
        factor: 1e-6,
        offset: 0.0,
    },
    UnitDef {
        symbol: "t",
        dimension: Dimension::Mass,
        factor: 1e3,
        offset: 0.0,
    },
    // Libra avoirdupois. El factor exacto por definicion internacional es
    // 0.453 592 37 kg. El metodo piloto usa al menos tres aproximaciones
    // distintas (453.592, 0.453592, 2.20462) y una truncada (0.0022). Esa
    // discrepancia esta registrada y **no** se resuelve aqui: ver
    // docs/metrology/NI-MCIT-B-01/INCONSISTENCIES.md, D-0002.
    UnitDef {
        symbol: "lb",
        dimension: Dimension::Mass,
        factor: 0.453_592_37,
        offset: 0.0,
    },
    // Longitud (base: m)
    UnitDef {
        symbol: "m",
        dimension: Dimension::Length,
        factor: 1.0,
        offset: 0.0,
    },
    UnitDef {
        symbol: "mm",
        dimension: Dimension::Length,
        factor: 1e-3,
        offset: 0.0,
    },
    UnitDef {
        symbol: "um",
        dimension: Dimension::Length,
        factor: 1e-6,
        offset: 0.0,
    },
    // Tiempo (base: s)
    UnitDef {
        symbol: "s",
        dimension: Dimension::Time,
        factor: 1.0,
        offset: 0.0,
    },
    UnitDef {
        symbol: "min",
        dimension: Dimension::Time,
        factor: 60.0,
        offset: 0.0,
    },
    UnitDef {
        symbol: "h",
        dimension: Dimension::Time,
        factor: 3600.0,
        offset: 0.0,
    },
    // Temperatura (base: K). Celsius es afin, no proporcional.
    UnitDef {
        symbol: "K",
        dimension: Dimension::Temperature,
        factor: 1.0,
        offset: 0.0,
    },
    UnitDef {
        symbol: "degC",
        dimension: Dimension::Temperature,
        factor: 1.0,
        offset: 273.15,
    },
    // Presion (base: Pa)
    UnitDef {
        symbol: "Pa",
        dimension: Dimension::Pressure,
        factor: 1.0,
        offset: 0.0,
    },
    UnitDef {
        symbol: "hPa",
        dimension: Dimension::Pressure,
        factor: 100.0,
        offset: 0.0,
    },
    UnitDef {
        symbol: "kPa",
        dimension: Dimension::Pressure,
        factor: 1000.0,
        offset: 0.0,
    },
];

/// Errores de resolucion y conversion de unidades.
#[derive(Debug, Clone, PartialEq, Eq, Error)]
pub enum UnitError {
    /// La unidad no existe en el catalogo autorizado.
    #[error("unidad desconocida: `{0}`")]
    Unknown(String),
    /// Se intento convertir entre dimensiones distintas.
    #[error("conversion incompatible: `{from}` y `{to}` pertenecen a dimensiones distintas")]
    DimensionMismatch {
        /// Unidad de origen.
        from: String,
        /// Unidad de destino.
        to: String,
    },
}

/// Unidad validada contra el catalogo.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Unit(&'static UnitDef);

impl Unit {
    /// Resuelve un simbolo contra el catalogo autorizado.
    pub fn parse(symbol: &str) -> Result<Self, UnitError> {
        CATALOG
            .iter()
            .find(|u| u.symbol == symbol)
            .map(Unit)
            .ok_or_else(|| UnitError::Unknown(symbol.to_owned()))
    }

    /// Simbolo canonico.
    #[must_use]
    pub const fn symbol(&self) -> &'static str {
        self.0.symbol
    }

    /// Dimension de la unidad.
    #[must_use]
    pub const fn dimension(&self) -> Dimension {
        self.0.dimension
    }

    /// Indica si dos unidades son convertibles entre si.
    #[must_use]
    pub fn is_compatible_with(&self, other: &Unit) -> bool {
        self.0.dimension == other.0.dimension
    }

    /// Convierte un valor de esta unidad a `target`.
    ///
    /// Devuelve `DimensionMismatch` si las dimensiones no coinciden. La
    /// conversion a la misma unidad es la identidad exacta (no se recalcula).
    pub fn convert(&self, value: f64, target: &Unit) -> Result<f64, UnitError> {
        if !self.is_compatible_with(target) {
            return Err(UnitError::DimensionMismatch {
                from: self.0.symbol.to_owned(),
                to: target.0.symbol.to_owned(),
            });
        }
        if self.0.symbol == target.0.symbol {
            return Ok(value);
        }
        let base = value * self.0.factor + self.0.offset;
        Ok((base - target.0.offset) / target.0.factor)
    }
}

impl fmt::Display for Unit {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str(self.0.symbol)
    }
}

impl Serialize for Unit {
    fn serialize<S: serde::Serializer>(&self, serializer: S) -> Result<S::Ok, S::Error> {
        serializer.serialize_str(self.0.symbol)
    }
}

impl<'de> Deserialize<'de> for Unit {
    fn deserialize<D: serde::Deserializer<'de>>(deserializer: D) -> Result<Self, D::Error> {
        let symbol = String::deserialize(deserializer)?;
        Unit::parse(&symbol).map_err(serde::de::Error::custom)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn unit(symbol: &str) -> Unit {
        match Unit::parse(symbol) {
            Ok(u) => u,
            Err(e) => panic!("unidad de prueba invalida: {e}"),
        }
    }

    #[test]
    fn resolves_units_from_catalog() {
        assert_eq!(unit("kg").dimension(), Dimension::Mass);
        assert!(matches!(Unit::parse("parsecs"), Err(UnitError::Unknown(_))));
    }

    #[test]
    fn the_pound_uses_the_exact_international_factor() {
        // 1 lb = 0.45359237 kg por definicion. El metodo piloto usa
        // aproximaciones distintas; la discrepancia esta registrada aparte.
        assert_eq!(unit("lb").convert(1.0, &unit("kg")), Ok(0.453_592_37));
        let grams = unit("lb").convert(1.0, &unit("g"));
        assert!(grams.is_ok_and(|g| (g - 453.592_37).abs() < 1e-9));
    }

    #[test]
    fn converts_within_the_same_dimension() {
        let converted = unit("g").convert(1500.0, &unit("kg"));
        assert_eq!(converted, Ok(1.5));
    }

    #[test]
    fn rejects_conversions_across_dimensions() {
        let result = unit("kg").convert(1.0, &unit("m"));
        assert!(matches!(result, Err(UnitError::DimensionMismatch { .. })));
    }

    #[test]
    fn same_unit_conversion_is_the_exact_identity() {
        let value = 0.123_456_789_012_345_67_f64;
        assert_eq!(unit("degC").convert(value, &unit("degC")), Ok(value));
    }

    #[test]
    fn temperature_is_affine_not_proportional() {
        // 0 degC == 273.15 K. Un factor puro daria 0 K: el offset es obligatorio.
        assert_eq!(unit("degC").convert(0.0, &unit("K")), Ok(273.15));
        assert_eq!(unit("K").convert(273.15, &unit("degC")), Ok(0.0));
    }
}
