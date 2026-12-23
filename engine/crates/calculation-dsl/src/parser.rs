//! Analizador sintactico descendente recursivo con precedencia explicita.

use thiserror::Error;

use crate::ast::{BinaryOp, Expr, UnaryOp};
use crate::lexer::{LexError, Span, Token, TokenKind, tokenize};

/// Profundidad maxima de anidamiento. Evita el desbordamiento de la pila.
// 128 niveles: las curvas polinomicas de CMC del metodo piloto (dos `si`
// anidados con tres polinomios de grado 4 escritos como sumas asociadas a la
// izquierda) superan los 64 niveles originales. Sigue siendo una cota dura
// contra expresiones patologicas.
pub const MAX_DEPTH: usize = 128;
/// Numero maximo de nodos por expresion.
pub const MAX_NODES: usize = 2_048;
/// Numero maximo de argumentos por llamada.
pub const MAX_ARGS: usize = 32;

/// Errores detectados al construir el arbol de sintaxis.
#[derive(Debug, Clone, PartialEq, Eq, Error)]
pub enum ParseError {
    /// Falla del analisis lexico.
    #[error(transparent)]
    Lex(#[from] LexError),
    /// Lexema inesperado.
    #[error("se esperaba {expected} pero se encontro {found} en la posicion {position}")]
    Unexpected {
        /// Descripcion de lo que se esperaba.
        expected: String,
        /// Descripcion de lo encontrado.
        found: String,
        /// Posicion en bytes.
        position: usize,
    },
    /// Expresion vacia.
    #[error("la expresion esta vacia")]
    Empty,
    /// Se excedio la profundidad maxima.
    #[error("la expresion excede la profundidad maxima de {MAX_DEPTH} niveles")]
    TooDeep,
    /// Se excedio el numero maximo de nodos.
    #[error("la expresion excede el maximo de {MAX_NODES} nodos")]
    TooLarge,
    /// Se excedio el numero maximo de argumentos.
    #[error("la funcion `{name}` recibe mas de {MAX_ARGS} argumentos")]
    TooManyArguments {
        /// Nombre de la funcion.
        name: String,
    },
    /// Texto residual tras una expresion completa.
    #[error("contenido sobrante despues de la expresion, en la posicion {position}")]
    TrailingInput {
        /// Posicion en bytes.
        position: usize,
    },
}

/// Convierte el texto de una expresion en un arbol de sintaxis validado
/// estructuralmente.
///
/// Esta funcion **no** resuelve variables ni comprueba el catalogo de
/// funciones: esa validacion semantica ocurre en `calculation-core`, donde se
/// conoce la definicion del metodo.
pub fn parse(source: &str) -> Result<Expr, ParseError> {
    let tokens = tokenize(source)?;
    let mut parser = Parser {
        tokens,
        position: 0,
        depth: 0,
    };

    if matches!(parser.peek_kind(), TokenKind::Eof) {
        return Err(ParseError::Empty);
    }

    let expr = parser.parse_or()?;

    match parser.peek() {
        Some(token) if token.kind != TokenKind::Eof => {
            return Err(ParseError::TrailingInput {
                position: token.span.start,
            });
        }
        _ => {}
    }

    if expr.node_count() > MAX_NODES {
        return Err(ParseError::TooLarge);
    }

    Ok(expr)
}

struct Parser {
    tokens: Vec<Token>,
    position: usize,
    depth: usize,
}

impl Parser {
    fn peek(&self) -> Option<&Token> {
        self.tokens.get(self.position)
    }

    fn peek_kind(&self) -> TokenKind {
        self.peek().map_or(TokenKind::Eof, |t| t.kind.clone())
    }

    fn peek_span(&self) -> Span {
        self.peek().map_or(Span::new(0, 0), |t| t.span)
    }

    fn advance(&mut self) -> Token {
        let token = self.tokens.get(self.position).cloned().unwrap_or(Token {
            kind: TokenKind::Eof,
            span: Span::new(0, 0),
        });
        if self.position < self.tokens.len() {
            self.position += 1;
        }
        token
    }

    fn expect(&mut self, expected: &TokenKind, description: &str) -> Result<Token, ParseError> {
        if &self.peek_kind() == expected {
            Ok(self.advance())
        } else {
            Err(ParseError::Unexpected {
                expected: description.to_owned(),
                found: self.peek_kind().to_string(),
                position: self.peek_span().start,
            })
        }
    }

    fn enter(&mut self) -> Result<(), ParseError> {
        self.depth += 1;
        if self.depth > MAX_DEPTH {
            Err(ParseError::TooDeep)
        } else {
            Ok(())
        }
    }

    fn leave(&mut self) {
        self.depth = self.depth.saturating_sub(1);
    }

    fn parse_or(&mut self) -> Result<Expr, ParseError> {
        self.enter()?;
        let mut left = self.parse_and()?;
        while matches!(self.peek_kind(), TokenKind::Or) {
            self.advance();
            let right = self.parse_and()?;
            left = binary(BinaryOp::Or, left, right);
        }
        self.leave();
        Ok(left)
    }

    fn parse_and(&mut self) -> Result<Expr, ParseError> {
        self.enter()?;
        let mut left = self.parse_comparison()?;
        while matches!(self.peek_kind(), TokenKind::And) {
            self.advance();
            let right = self.parse_comparison()?;
            left = binary(BinaryOp::And, left, right);
        }
        self.leave();
        Ok(left)
    }

    fn parse_comparison(&mut self) -> Result<Expr, ParseError> {
        self.enter()?;
        let mut left = self.parse_additive()?;
        loop {
            let op = match self.peek_kind() {
                TokenKind::Eq => BinaryOp::Equal,
                TokenKind::Ne => BinaryOp::NotEqual,
                TokenKind::Lt => BinaryOp::Less,
                TokenKind::Le => BinaryOp::LessOrEqual,
                TokenKind::Gt => BinaryOp::Greater,
                TokenKind::Ge => BinaryOp::GreaterOrEqual,
                _ => break,
            };
            self.advance();
            let right = self.parse_additive()?;
            left = binary(op, left, right);
        }
        self.leave();
        Ok(left)
    }

    fn parse_additive(&mut self) -> Result<Expr, ParseError> {
        self.enter()?;
        let mut left = self.parse_multiplicative()?;
        loop {
            let op = match self.peek_kind() {
                TokenKind::Plus => BinaryOp::Add,
                TokenKind::Minus => BinaryOp::Subtract,
                _ => break,
            };
            self.advance();
            let right = self.parse_multiplicative()?;
            left = binary(op, left, right);
        }
        self.leave();
        Ok(left)
    }

    fn parse_multiplicative(&mut self) -> Result<Expr, ParseError> {
        self.enter()?;
        let mut left = self.parse_unary()?;
        loop {
            let op = match self.peek_kind() {
                TokenKind::Star => BinaryOp::Multiply,
                TokenKind::Slash => BinaryOp::Divide,
                _ => break,
            };
            self.advance();
            let right = self.parse_unary()?;
            left = binary(op, left, right);
        }
        self.leave();
        Ok(left)
    }

    fn parse_unary(&mut self) -> Result<Expr, ParseError> {
        self.enter()?;
        let result = match self.peek_kind() {
            TokenKind::Minus => {
                let token = self.advance();
                let operand = self.parse_unary()?;
                let span = Span::new(token.span.start, operand.span().end);
                Ok(Expr::Unary {
                    op: UnaryOp::Negate,
                    operand: Box::new(operand),
                    span,
                })
            }
            TokenKind::Not => {
                let token = self.advance();
                let operand = self.parse_unary()?;
                let span = Span::new(token.span.start, operand.span().end);
                Ok(Expr::Unary {
                    op: UnaryOp::Not,
                    operand: Box::new(operand),
                    span,
                })
            }
            _ => self.parse_power(),
        };
        self.leave();
        result
    }

    /// La potencia es asociativa por la derecha: `2^3^2 == 2^(3^2)`.
    fn parse_power(&mut self) -> Result<Expr, ParseError> {
        self.enter()?;
        let base = self.parse_primary()?;
        let result = if matches!(self.peek_kind(), TokenKind::Caret) {
            self.advance();
            let exponent = self.parse_unary()?;
            Ok(binary(BinaryOp::Power, base, exponent))
        } else {
            Ok(base)
        };
        self.leave();
        result
    }

    fn parse_primary(&mut self) -> Result<Expr, ParseError> {
        let token = self.advance();
        match token.kind {
            TokenKind::Number(value) => Ok(Expr::Number {
                value,
                span: token.span,
            }),
            TokenKind::Text(value) => Ok(Expr::Text {
                value,
                span: token.span,
            }),
            TokenKind::Boolean(value) => Ok(Expr::Boolean {
                value,
                span: token.span,
            }),
            TokenKind::LParen => {
                let inner = self.parse_or()?;
                self.expect(&TokenKind::RParen, "`)`")?;
                Ok(inner)
            }
            TokenKind::Identifier(name) => {
                if matches!(self.peek_kind(), TokenKind::LParen) {
                    self.advance();
                    let mut args = Vec::new();
                    if !matches!(self.peek_kind(), TokenKind::RParen) {
                        loop {
                            args.push(self.parse_or()?);
                            if args.len() > MAX_ARGS {
                                return Err(ParseError::TooManyArguments { name });
                            }
                            if matches!(self.peek_kind(), TokenKind::Comma) {
                                self.advance();
                            } else {
                                break;
                            }
                        }
                    }
                    let close = self.expect(&TokenKind::RParen, "`)`")?;
                    Ok(Expr::Call {
                        name,
                        args,
                        span: Span::new(token.span.start, close.span.end),
                    })
                } else {
                    Ok(Expr::Variable {
                        name,
                        span: token.span,
                    })
                }
            }
            other => Err(ParseError::Unexpected {
                expected: "un valor, una variable o `(`".to_owned(),
                found: other.to_string(),
                position: token.span.start,
            }),
        }
    }
}

fn binary(op: BinaryOp, left: Expr, right: Expr) -> Expr {
    let span = Span::new(left.span().start, right.span().end);
    Expr::Binary {
        op,
        left: Box::new(left),
        right: Box::new(right),
        span,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn render(expr: &Expr) -> String {
        match expr {
            Expr::Number { value, .. } => format!("{value}"),
            Expr::Text { value, .. } => format!("\"{value}\""),
            Expr::Boolean { value, .. } => format!("{value}"),
            Expr::Variable { name, .. } => name.clone(),
            Expr::Call { name, args, .. } => {
                let rendered: Vec<String> = args.iter().map(render).collect();
                format!("{name}({})", rendered.join(", "))
            }
            Expr::Unary { op, operand, .. } => {
                let symbol = match op {
                    UnaryOp::Negate => "-",
                    UnaryOp::Not => "not ",
                };
                format!("({symbol}{})", render(operand))
            }
            Expr::Binary {
                op, left, right, ..
            } => {
                format!("({} {} {})", render(left), op.symbol(), render(right))
            }
        }
    }

    fn parsed(source: &str) -> Expr {
        match parse(source) {
            Ok(expr) => expr,
            Err(e) => panic!("`{source}` deberia analizarse: {e}"),
        }
    }

    #[test]
    fn respects_arithmetic_precedence() {
        assert_eq!(render(&parsed("1 + 2 * 3")), "(1 + (2 * 3))");
        assert_eq!(render(&parsed("(1 + 2) * 3")), "((1 + 2) * 3)");
    }

    #[test]
    fn power_is_right_associative() {
        assert_eq!(render(&parsed("2 ^ 3 ^ 2")), "(2 ^ (3 ^ 2))");
    }

    #[test]
    fn subtraction_is_left_associative() {
        assert_eq!(render(&parsed("10 - 3 - 2")), "((10 - 3) - 2)");
    }

    #[test]
    fn comparison_binds_looser_than_arithmetic() {
        assert_eq!(render(&parsed("a + 1 >= b * 2")), "((a + 1) >= (b * 2))");
    }

    #[test]
    fn parses_nested_calls() {
        let expr = parsed("promedio(lectura_1, maximo(lectura_2, 0))");
        assert_eq!(render(&expr), "promedio(lectura_1, maximo(lectura_2, 0))");
        assert_eq!(
            expr.referenced_variables().into_iter().collect::<Vec<_>>(),
            vec!["lectura_1", "lectura_2"]
        );
        assert_eq!(
            expr.referenced_functions().into_iter().collect::<Vec<_>>(),
            vec!["maximo", "promedio"]
        );
    }

    #[test]
    fn rejects_incomplete_expressions() {
        assert!(matches!(parse("1 +"), Err(ParseError::Unexpected { .. })));
        assert!(matches!(
            parse("(1 + 2"),
            Err(ParseError::Unexpected { .. })
        ));
        assert!(matches!(parse(""), Err(ParseError::Empty)));
        assert!(matches!(
            parse("1 2"),
            Err(ParseError::TrailingInput { .. })
        ));
    }

    #[test]
    fn bounds_nesting_depth() {
        let deep = format!(
            "{}1{}",
            "(".repeat(MAX_DEPTH + 5),
            ")".repeat(MAX_DEPTH + 5)
        );
        assert_eq!(parse(&deep), Err(ParseError::TooDeep));
    }

    #[test]
    fn bounds_argument_count() {
        let args = vec!["1"; MAX_ARGS + 2].join(", ");
        assert!(matches!(
            parse(&format!("f({args})")),
            Err(ParseError::TooManyArguments { .. })
        ));
    }
}
