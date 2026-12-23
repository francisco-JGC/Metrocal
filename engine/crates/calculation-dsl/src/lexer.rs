//! Analizador lexico del DSL de expresiones.

use std::fmt;

use thiserror::Error;

/// Posicion de un lexema dentro del texto fuente (en bytes).
#[derive(Debug, Clone, Copy, PartialEq, Eq, serde::Serialize, serde::Deserialize)]
pub struct Span {
    /// Desplazamiento inicial, inclusivo.
    pub start: usize,
    /// Desplazamiento final, exclusivo.
    pub end: usize,
}

impl Span {
    /// Construye un span.
    #[must_use]
    pub const fn new(start: usize, end: usize) -> Self {
        Self { start, end }
    }
}

/// Lexemas reconocidos por el DSL.
#[derive(Debug, Clone, PartialEq)]
pub enum TokenKind {
    /// Literal numerico en notacion decimal o cientifica.
    Number(f64),
    /// Literal de texto delimitado por comillas dobles.
    Text(String),
    /// Literal booleano.
    Boolean(bool),
    /// Identificador semantico de variable o nombre de funcion.
    Identifier(String),
    /// `+`
    Plus,
    /// `-`
    Minus,
    /// `*`
    Star,
    /// `/`
    Slash,
    /// `^`
    Caret,
    /// `(`
    LParen,
    /// `)`
    RParen,
    /// `,`
    Comma,
    /// `==`
    Eq,
    /// `!=`
    Ne,
    /// `<`
    Lt,
    /// `<=`
    Le,
    /// `>`
    Gt,
    /// `>=`
    Ge,
    /// `and`
    And,
    /// `or`
    Or,
    /// `not`
    Not,
    /// Fin de la entrada.
    Eof,
}

impl fmt::Display for TokenKind {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::Number(n) => write!(f, "numero `{n}`"),
            Self::Text(t) => write!(f, "texto `{t}`"),
            Self::Boolean(b) => write!(f, "booleano `{b}`"),
            Self::Identifier(i) => write!(f, "identificador `{i}`"),
            Self::Plus => f.write_str("`+`"),
            Self::Minus => f.write_str("`-`"),
            Self::Star => f.write_str("`*`"),
            Self::Slash => f.write_str("`/`"),
            Self::Caret => f.write_str("`^`"),
            Self::LParen => f.write_str("`(`"),
            Self::RParen => f.write_str("`)`"),
            Self::Comma => f.write_str("`,`"),
            Self::Eq => f.write_str("`==`"),
            Self::Ne => f.write_str("`!=`"),
            Self::Lt => f.write_str("`<`"),
            Self::Le => f.write_str("`<=`"),
            Self::Gt => f.write_str("`>`"),
            Self::Ge => f.write_str("`>=`"),
            Self::And => f.write_str("`and`"),
            Self::Or => f.write_str("`or`"),
            Self::Not => f.write_str("`not`"),
            Self::Eof => f.write_str("fin de expresion"),
        }
    }
}

/// Lexema con su posicion.
#[derive(Debug, Clone, PartialEq)]
pub struct Token {
    /// Tipo de lexema.
    pub kind: TokenKind,
    /// Posicion en el texto fuente.
    pub span: Span,
}

/// Errores detectados durante el analisis lexico.
#[derive(Debug, Clone, PartialEq, Eq, Error)]
pub enum LexError {
    /// Caracter no permitido por la gramatica.
    #[error("caracter no permitido `{character}` en la posicion {position}")]
    UnexpectedCharacter {
        /// Caracter encontrado.
        character: char,
        /// Posicion en bytes.
        position: usize,
    },
    /// Literal numerico mal formado.
    #[error("numero invalido `{literal}` en la posicion {position}")]
    InvalidNumber {
        /// Texto del literal.
        literal: String,
        /// Posicion en bytes.
        position: usize,
    },
    /// Cadena de texto sin comilla de cierre.
    #[error("cadena de texto sin cerrar iniciada en la posicion {position}")]
    UnterminatedText {
        /// Posicion en bytes.
        position: usize,
    },
    /// La expresion supera el limite de longitud permitido.
    #[error("la expresion excede el limite de {limit} caracteres")]
    TooLong {
        /// Limite configurado.
        limit: usize,
    },
}

/// Limite de longitud de una expresion. Acota el costo del analisis.
pub const MAX_EXPRESSION_LEN: usize = 8_192;

/// Convierte el texto de una expresion en lexemas.
///
/// No ejecuta nada: el DSL no admite `eval`, comandos ni codigo arbitrario.
pub fn tokenize(source: &str) -> Result<Vec<Token>, LexError> {
    if source.len() > MAX_EXPRESSION_LEN {
        return Err(LexError::TooLong {
            limit: MAX_EXPRESSION_LEN,
        });
    }

    let chars: Vec<char> = source.chars().collect();
    let mut tokens = Vec::new();
    let mut i = 0usize;

    while i < chars.len() {
        let Some(&c) = chars.get(i) else { break };

        if c.is_whitespace() {
            i += 1;
            continue;
        }

        let start = i;

        let kind = if c.is_ascii_digit()
            || (c == '.' && matches!(chars.get(i + 1), Some(d) if d.is_ascii_digit()))
        {
            let mut literal = String::new();
            let mut seen_exponent = false;
            while let Some(&ch) = chars.get(i) {
                if ch.is_ascii_digit() || ch == '.' {
                    literal.push(ch);
                    i += 1;
                } else if (ch == 'e' || ch == 'E') && !seen_exponent {
                    seen_exponent = true;
                    literal.push(ch);
                    i += 1;
                    if let Some(&sign) = chars.get(i)
                        && (sign == '+' || sign == '-')
                    {
                        literal.push(sign);
                        i += 1;
                    }
                } else {
                    break;
                }
            }
            let value = literal
                .parse::<f64>()
                .map_err(|_| LexError::InvalidNumber {
                    literal: literal.clone(),
                    position: start,
                })?;
            if !value.is_finite() {
                return Err(LexError::InvalidNumber {
                    literal,
                    position: start,
                });
            }
            TokenKind::Number(value)
        } else if c == '"' {
            i += 1;
            let mut text = String::new();
            let mut closed = false;
            while let Some(&ch) = chars.get(i) {
                i += 1;
                if ch == '"' {
                    closed = true;
                    break;
                }
                text.push(ch);
            }
            if !closed {
                return Err(LexError::UnterminatedText { position: start });
            }
            TokenKind::Text(text)
        } else if c.is_alphabetic() || c == '_' {
            let mut ident = String::new();
            while let Some(&ch) = chars.get(i) {
                if ch.is_alphanumeric() || ch == '_' {
                    ident.push(ch);
                    i += 1;
                } else {
                    break;
                }
            }
            match ident.as_str() {
                "and" => TokenKind::And,
                "or" => TokenKind::Or,
                "not" => TokenKind::Not,
                // El DSL lo escriben metrologos: los literales logicos
                // tambien van en espanol. Ver docs/adr/0012.
                "true" | "verdadero" => TokenKind::Boolean(true),
                "false" | "falso" => TokenKind::Boolean(false),
                _ => TokenKind::Identifier(ident),
            }
        } else {
            i += 1;
            match c {
                '+' => TokenKind::Plus,
                '-' => TokenKind::Minus,
                '*' => TokenKind::Star,
                '/' => TokenKind::Slash,
                '^' => TokenKind::Caret,
                '(' => TokenKind::LParen,
                ')' => TokenKind::RParen,
                ',' => TokenKind::Comma,
                '=' => {
                    if chars.get(i) == Some(&'=') {
                        i += 1;
                        TokenKind::Eq
                    } else {
                        return Err(LexError::UnexpectedCharacter {
                            character: c,
                            position: start,
                        });
                    }
                }
                '!' => {
                    if chars.get(i) == Some(&'=') {
                        i += 1;
                        TokenKind::Ne
                    } else {
                        return Err(LexError::UnexpectedCharacter {
                            character: c,
                            position: start,
                        });
                    }
                }
                '<' => {
                    if chars.get(i) == Some(&'=') {
                        i += 1;
                        TokenKind::Le
                    } else {
                        TokenKind::Lt
                    }
                }
                '>' => {
                    if chars.get(i) == Some(&'=') {
                        i += 1;
                        TokenKind::Ge
                    } else {
                        TokenKind::Gt
                    }
                }
                other => {
                    return Err(LexError::UnexpectedCharacter {
                        character: other,
                        position: start,
                    });
                }
            }
        };

        tokens.push(Token {
            kind,
            span: Span::new(start, i),
        });
    }

    tokens.push(Token {
        kind: TokenKind::Eof,
        span: Span::new(chars.len(), chars.len()),
    });
    Ok(tokens)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn kinds(source: &str) -> Vec<TokenKind> {
        match tokenize(source) {
            Ok(tokens) => tokens.into_iter().map(|t| t.kind).collect(),
            Err(e) => panic!("no deberia fallar: {e}"),
        }
    }

    #[test]
    fn recognizes_operators_and_literals() {
        assert_eq!(
            kinds("masa_neta * 2.5e-3 >= 1"),
            vec![
                TokenKind::Identifier("masa_neta".into()),
                TokenKind::Star,
                TokenKind::Number(2.5e-3),
                TokenKind::Ge,
                TokenKind::Number(1.0),
                TokenKind::Eof,
            ]
        );
    }

    #[test]
    fn recognizes_reserved_words() {
        assert_eq!(
            kinds("true and not false"),
            vec![
                TokenKind::Boolean(true),
                TokenKind::And,
                TokenKind::Not,
                TokenKind::Boolean(false),
                TokenKind::Eof,
            ]
        );
    }

    #[test]
    fn rejects_disallowed_characters() {
        // `$`, `;` y `@` podrian habilitar inyeccion si se toleraran.
        for src in ["a $ b", "a; b", "a @ b"] {
            assert!(
                matches!(tokenize(src), Err(LexError::UnexpectedCharacter { .. })),
                "{src}"
            );
        }
    }

    #[test]
    fn rejects_plain_assignment() {
        assert!(matches!(
            tokenize("a = 1"),
            Err(LexError::UnexpectedCharacter { .. })
        ));
    }

    #[test]
    fn rejects_unterminated_text() {
        assert!(matches!(
            tokenize("\"abc"),
            Err(LexError::UnterminatedText { .. })
        ));
    }

    #[test]
    fn rejects_overlong_expressions() {
        let source = "1+".repeat(MAX_EXPRESSION_LEN);
        assert!(matches!(tokenize(&source), Err(LexError::TooLong { .. })));
    }
}
