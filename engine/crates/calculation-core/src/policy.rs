//! Politicas numericas versionadas.
//!
//! El motor NO redondea automaticamente los resultados intermedios. Cada
//! politica declara de forma explicita que ocurre en la entrada, durante el
//! calculo y en la salida. Cambiar una politica cambia el resultado publicado,
//! por lo que forma parte de la version del metodo y queda registrada en la
//! traza de cada ejecucion.

use serde::{Deserialize, Serialize};

/// Aritmetica utilizada por el evaluador.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Arithmetic {
    /// IEEE 754 binary64. Equivale al comportamiento de una hoja de calculo.
    #[default]
    Binary64,
}

/// Modo de redondeo.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum RoundingMode {
    /// No se redondea.
    #[default]
    None,
    /// Al mas cercano; los empates se alejan de cero (criterio de Excel).
    HalfAwayFromZero,
    /// Al mas cercano; los empates van al digito par (IEEE 754 por defecto).
    HalfToEven,
    /// Hacia cero.
    TowardZero,
}

/// Forma de expresar la precision de un valor publicado.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(tag = "type", rename_all = "snake_case")]
pub enum Precision {
    /// Numero fijo de decimales.
    DecimalPlaces {
        /// Cantidad de decimales.
        places: u8,
    },
    /// Numero de cifras significativas.
    SignificantDigits {
        /// Cantidad de cifras.
        digits: u8,
    },
}

/// Politica numerica completa asociada a una version de metodo.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct NumericPolicy {
    /// Identificador estable de la politica, por ejemplo `binary64-sin-redondeo-intermedio-v1`.
    pub id: String,
    /// Aritmetica del evaluador.
    #[serde(default)]
    pub arithmetic: Arithmetic,
    /// Redondeo aplicado a los resultados intermedios. Por omision, ninguno.
    #[serde(default)]
    pub intermediate_rounding: RoundingMode,
    /// Redondeo aplicado al publicar un resultado.
    #[serde(default)]
    pub output_rounding: RoundingMode,
    /// Precision de publicacion. `None` conserva el valor sin formatear.
    #[serde(default)]
    pub output_precision: Option<Precision>,
}

impl Default for NumericPolicy {
    fn default() -> Self {
        Self {
            id: "binary64-sin-redondeo-intermedio-v1".to_owned(),
            arithmetic: Arithmetic::Binary64,
            intermediate_rounding: RoundingMode::None,
            output_rounding: RoundingMode::None,
            output_precision: None,
        }
    }
}

impl NumericPolicy {
    /// Aplica el redondeo de publicacion a un valor.
    ///
    /// Devuelve el valor sin modificar cuando la politica no define redondeo.
    /// El valor **sin formatear** siempre se conserva por separado en la traza.
    #[must_use]
    pub fn apply_output(&self, value: f64) -> f64 {
        let Some(precision) = self.output_precision else {
            return round(value, self.output_rounding, None);
        };
        match precision {
            Precision::DecimalPlaces { places } => {
                round(value, self.output_rounding, Some(i32::from(places)))
            }
            Precision::SignificantDigits { digits } => {
                round_significant(value, self.output_rounding, digits)
            }
        }
    }

    /// Aplica el redondeo intermedio configurado (por omision, ninguno).
    #[must_use]
    pub fn apply_intermediate(&self, value: f64) -> f64 {
        round(value, self.intermediate_rounding, None)
    }
}

/// Redondea `value` con el modo indicado a `decimals` posiciones decimales.
///
/// Con `decimals = None` se redondea a entero. Con `RoundingMode::None` el
/// valor se devuelve intacto.
#[must_use]
pub fn round(value: f64, mode: RoundingMode, decimals: Option<i32>) -> f64 {
    if mode == RoundingMode::None || !value.is_finite() {
        return value;
    }
    let scale = 10f64.powi(decimals.unwrap_or(0));
    if !scale.is_finite() || scale == 0.0 {
        return value;
    }
    let scaled = value * scale;
    if !scaled.is_finite() {
        return value;
    }
    let rounded = match mode {
        RoundingMode::None => scaled,
        RoundingMode::HalfAwayFromZero => scaled.round(),
        RoundingMode::HalfToEven => scaled.round_ties_even(),
        RoundingMode::TowardZero => scaled.trunc(),
    };
    rounded / scale
}

/// Redondea a un numero de cifras significativas.
#[must_use]
pub fn round_significant(value: f64, mode: RoundingMode, digits: u8) -> f64 {
    if mode == RoundingMode::None || value == 0.0 || !value.is_finite() || digits == 0 {
        return value;
    }
    let magnitude = value.abs().log10().floor();
    if !magnitude.is_finite() {
        return value;
    }
    let decimals = i32::from(digits) - 1 - magnitude as i32;
    round(value, mode, Some(decimals))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn sin_politica_no_se_modifica_el_valor() {
        let policy = NumericPolicy::default();
        let value = 1.0 / 3.0;
        assert_eq!(policy.apply_output(value), value);
        assert_eq!(policy.apply_intermediate(value), value);
    }

    #[test]
    fn los_modos_de_redondeo_difieren_en_los_empates() {
        assert_eq!(round(0.5, RoundingMode::HalfAwayFromZero, None), 1.0);
        assert_eq!(round(0.5, RoundingMode::HalfToEven, None), 0.0);
        assert_eq!(round(1.5, RoundingMode::HalfToEven, None), 2.0);
        assert_eq!(round(-0.5, RoundingMode::HalfAwayFromZero, None), -1.0);
        assert_eq!(round(1.9, RoundingMode::TowardZero, None), 1.0);
    }

    #[test]
    fn redondea_a_decimales_declarados() {
        let policy = NumericPolicy {
            output_rounding: RoundingMode::HalfAwayFromZero,
            output_precision: Some(Precision::DecimalPlaces { places: 3 }),
            ..NumericPolicy::default()
        };
        assert_eq!(policy.apply_output(1.234_56), 1.235);
    }

    #[test]
    fn redondea_a_cifras_significativas() {
        let policy = NumericPolicy {
            output_rounding: RoundingMode::HalfAwayFromZero,
            output_precision: Some(Precision::SignificantDigits { digits: 2 }),
            ..NumericPolicy::default()
        };
        assert_eq!(policy.apply_output(0.001_234), 0.0012);
        assert_eq!(policy.apply_output(12_345.0), 12_000.0);
    }

    #[test]
    fn el_cero_se_conserva_exacto() {
        let policy = NumericPolicy {
            output_rounding: RoundingMode::HalfAwayFromZero,
            output_precision: Some(Precision::SignificantDigits { digits: 3 }),
            ..NumericPolicy::default()
        };
        assert_eq!(policy.apply_output(0.0), 0.0);
    }
}
