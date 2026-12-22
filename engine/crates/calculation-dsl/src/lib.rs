//! DSL de expresiones del motor de calculo de Metrocal.
//!
//! El lenguaje es **restringido y declarativo**. No existe `eval`, no se
//! ejecuta codigo arbitrario, no hay acceso al sistema de archivos, a la red ni
//! a comandos del sistema. Una expresion solo puede:
//!
//! - combinar literales numericos, de texto y booleanos;
//! - referenciar variables declaradas en la version del metodo;
//! - invocar funciones del catalogo autorizado;
//! - aplicar los operadores aritmeticos, de comparacion y logicos permitidos.
//!
//! Las referencias de hoja de calculo (`A1`, `$B$23`) **no** son identificadores
//! validos: se conservan unicamente como evidencia de procedencia en los
//! metadatos de la variable, nunca dentro de una formula.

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

pub mod ast;
pub mod lexer;
pub mod parser;

pub use ast::{BinaryOp, Expr, UnaryOp};
pub use lexer::{LexError, Span, Token, TokenKind, tokenize};
pub use parser::{ParseError, parse};

/// Motivo por el que un identificador no es admisible.
#[derive(Debug, Clone, PartialEq, Eq, thiserror::Error)]
pub enum IdentifierError {
    /// El identificador esta vacio o excede la longitud permitida.
    #[error("longitud invalida: debe tener entre 1 y {MAX_IDENTIFIER_LEN} caracteres")]
    InvalidLength,
    /// Contiene caracteres fuera del conjunto permitido.
    #[error("caracter no permitido `{0}`: use letras ASCII, digitos y guion bajo")]
    InvalidCharacter(char),
    /// Empieza por un digito.
    #[error("no puede comenzar con un digito")]
    LeadingDigit,
    /// Coincide con una palabra reservada del lenguaje.
    #[error("`{0}` es una palabra reservada del DSL")]
    ReservedWord(String),
    /// Tiene la forma de una referencia de hoja de calculo.
    #[error(
        "`{0}` parece una referencia de hoja de calculo; use un identificador semantico y registre la celda como evidencia de procedencia"
    )]
    SpreadsheetReference(String),
}

/// Longitud maxima de un identificador de variable.
pub const MAX_IDENTIFIER_LEN: usize = 64;

/// Palabras reservadas que no pueden usarse como nombre de variable.
pub const RESERVED_WORDS: &[&str] = &["and", "or", "not", "true", "false"];

/// Valida que un identificador sea un nombre semantico admisible.
///
/// Rechaza explicitamente la forma `LETRAS + DIGITOS` (`A1`, `BC23`) porque
/// corresponde a una celda de Excel y no a un concepto metrologico.
pub fn validate_identifier(name: &str) -> Result<(), IdentifierError> {
    if name.is_empty() || name.len() > MAX_IDENTIFIER_LEN {
        return Err(IdentifierError::InvalidLength);
    }
    if let Some(c) = name
        .chars()
        .find(|c| !(c.is_ascii_alphanumeric() || *c == '_'))
    {
        return Err(IdentifierError::InvalidCharacter(c));
    }
    if name.starts_with(|c: char| c.is_ascii_digit()) {
        return Err(IdentifierError::LeadingDigit);
    }
    if RESERVED_WORDS.contains(&name) {
        return Err(IdentifierError::ReservedWord(name.to_owned()));
    }
    if looks_like_spreadsheet_reference(name) {
        return Err(IdentifierError::SpreadsheetReference(name.to_owned()));
    }
    Ok(())
}

fn looks_like_spreadsheet_reference(name: &str) -> bool {
    let letters = name.chars().take_while(char::is_ascii_alphabetic).count();
    if letters == 0 || letters > 3 || letters == name.len() {
        return false;
    }
    let rest = &name[letters..];
    !rest.is_empty() && rest.len() <= 7 && rest.chars().all(|c| c.is_ascii_digit())
}

#[cfg(test)]
mod tests {
    use super::*;
    use proptest::prelude::*;

    #[test]
    fn acepta_identificadores_semanticos() {
        for name in [
            "masa_neta",
            "lectura_1",
            "u_combinada",
            "_temporal",
            "T_ambiente",
        ] {
            assert_eq!(validate_identifier(name), Ok(()), "{name}");
        }
    }

    #[test]
    fn rechaza_referencias_de_hoja_de_calculo() {
        for name in ["A1", "B23", "AB7", "ZZZ9999"] {
            assert!(
                matches!(
                    validate_identifier(name),
                    Err(IdentifierError::SpreadsheetReference(_))
                ),
                "{name} deberia rechazarse"
            );
        }
    }

    #[test]
    fn rechaza_palabras_reservadas_y_caracteres_invalidos() {
        assert!(matches!(
            validate_identifier("and"),
            Err(IdentifierError::ReservedWord(_))
        ));
        assert!(matches!(
            validate_identifier("a-b"),
            Err(IdentifierError::InvalidCharacter('-'))
        ));
        assert!(matches!(
            validate_identifier("1a"),
            Err(IdentifierError::LeadingDigit)
        ));
        assert!(matches!(
            validate_identifier(""),
            Err(IdentifierError::InvalidLength)
        ));
    }

    proptest! {
        /// El analizador nunca debe entrar en panico, cualquiera que sea la entrada.
        #[test]
        fn el_analisis_nunca_entra_en_panico(source in ".{0,200}") {
            let _ = parse(&source);
        }

        /// Una suma de literales positivos produce exactamente tres nodos.
        /// (Un literal negativo anade un nodo de negacion unaria.)
        #[test]
        fn suma_de_literales_es_estable(a in 0.0f64..1e6, b in 0.0f64..1e6) {
            let source = format!("({a:?}) + ({b:?})");
            let expr = parse(&source).expect("expresion valida");
            prop_assert_eq!(expr.node_count(), 3);
            prop_assert!(expr.referenced_variables().is_empty());
        }

        /// Un literal negativo se analiza como negacion unaria de un literal.
        #[test]
        fn el_literal_negativo_es_una_negacion_unaria(a in 1e-6f64..1e6) {
            let expr = parse(&format!("-{a:?}")).expect("expresion valida");
            prop_assert_eq!(expr.node_count(), 2);
            prop_assert_eq!(expr.depth(), 2);
        }
    }
}
