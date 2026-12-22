//! Arbol de sintaxis abstracta del DSL.

use std::collections::BTreeSet;

use serde::{Deserialize, Serialize};

use crate::lexer::Span;

/// Operadores binarios autorizados.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum BinaryOp {
    /// Suma.
    Add,
    /// Resta.
    Subtract,
    /// Multiplicacion.
    Multiply,
    /// Division.
    Divide,
    /// Potencia.
    Power,
    /// Igualdad.
    Equal,
    /// Desigualdad.
    NotEqual,
    /// Menor que.
    Less,
    /// Menor o igual que.
    LessOrEqual,
    /// Mayor que.
    Greater,
    /// Mayor o igual que.
    GreaterOrEqual,
    /// Conjuncion logica.
    And,
    /// Disyuncion logica.
    Or,
}

impl BinaryOp {
    /// Simbolo canonico usado al reconstruir la expresion.
    #[must_use]
    pub const fn symbol(self) -> &'static str {
        match self {
            Self::Add => "+",
            Self::Subtract => "-",
            Self::Multiply => "*",
            Self::Divide => "/",
            Self::Power => "^",
            Self::Equal => "==",
            Self::NotEqual => "!=",
            Self::Less => "<",
            Self::LessOrEqual => "<=",
            Self::Greater => ">",
            Self::GreaterOrEqual => ">=",
            Self::And => "and",
            Self::Or => "or",
        }
    }
}

/// Operadores unarios autorizados.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum UnaryOp {
    /// Negacion aritmetica.
    Negate,
    /// Negacion logica.
    Not,
}

/// Nodo del arbol de sintaxis.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(tag = "node", rename_all = "snake_case")]
pub enum Expr {
    /// Literal numerico.
    Number {
        /// Valor en binary64 tal como fue escrito.
        value: f64,
        /// Posicion en el texto fuente.
        span: Span,
    },
    /// Literal de texto.
    Text {
        /// Contenido.
        value: String,
        /// Posicion en el texto fuente.
        span: Span,
    },
    /// Literal booleano.
    Boolean {
        /// Valor.
        value: bool,
        /// Posicion en el texto fuente.
        span: Span,
    },
    /// Referencia a una variable del metodo.
    Variable {
        /// Identificador semantico.
        name: String,
        /// Posicion en el texto fuente.
        span: Span,
    },
    /// Llamada a una funcion del catalogo autorizado.
    Call {
        /// Nombre de la funcion.
        name: String,
        /// Argumentos en orden.
        args: Vec<Expr>,
        /// Posicion en el texto fuente.
        span: Span,
    },
    /// Operacion unaria.
    Unary {
        /// Operador.
        op: UnaryOp,
        /// Operando.
        operand: Box<Expr>,
        /// Posicion en el texto fuente.
        span: Span,
    },
    /// Operacion binaria.
    Binary {
        /// Operador.
        op: BinaryOp,
        /// Operando izquierdo.
        left: Box<Expr>,
        /// Operando derecho.
        right: Box<Expr>,
        /// Posicion en el texto fuente.
        span: Span,
    },
}

impl Expr {
    /// Posicion del nodo en el texto fuente.
    #[must_use]
    pub const fn span(&self) -> Span {
        match self {
            Self::Number { span, .. }
            | Self::Text { span, .. }
            | Self::Boolean { span, .. }
            | Self::Variable { span, .. }
            | Self::Call { span, .. }
            | Self::Unary { span, .. }
            | Self::Binary { span, .. } => *span,
        }
    }

    /// Numero total de nodos. Se usa para acotar el costo de ejecucion.
    #[must_use]
    pub fn node_count(&self) -> usize {
        match self {
            Self::Number { .. }
            | Self::Text { .. }
            | Self::Boolean { .. }
            | Self::Variable { .. } => 1,
            Self::Call { args, .. } => 1 + args.iter().map(Expr::node_count).sum::<usize>(),
            Self::Unary { operand, .. } => 1 + operand.node_count(),
            Self::Binary { left, right, .. } => 1 + left.node_count() + right.node_count(),
        }
    }

    /// Profundidad maxima del arbol.
    #[must_use]
    pub fn depth(&self) -> usize {
        match self {
            Self::Number { .. }
            | Self::Text { .. }
            | Self::Boolean { .. }
            | Self::Variable { .. } => 1,
            Self::Call { args, .. } => 1 + args.iter().map(Expr::depth).max().unwrap_or_default(),
            Self::Unary { operand, .. } => 1 + operand.depth(),
            Self::Binary { left, right, .. } => 1 + left.depth().max(right.depth()),
        }
    }

    /// Identificadores de variable referenciados, ordenados y sin repeticion.
    #[must_use]
    pub fn referenced_variables(&self) -> BTreeSet<String> {
        let mut out = BTreeSet::new();
        self.collect_variables(&mut out);
        out
    }

    fn collect_variables(&self, out: &mut BTreeSet<String>) {
        match self {
            Self::Variable { name, .. } => {
                out.insert(name.clone());
            }
            Self::Call { args, .. } => {
                for arg in args {
                    arg.collect_variables(out);
                }
            }
            Self::Unary { operand, .. } => operand.collect_variables(out),
            Self::Binary { left, right, .. } => {
                left.collect_variables(out);
                right.collect_variables(out);
            }
            Self::Number { .. } | Self::Text { .. } | Self::Boolean { .. } => {}
        }
    }

    /// Funciones invocadas, ordenadas y sin repeticion.
    #[must_use]
    pub fn referenced_functions(&self) -> BTreeSet<String> {
        let mut out = BTreeSet::new();
        self.collect_functions(&mut out);
        out
    }

    fn collect_functions(&self, out: &mut BTreeSet<String>) {
        match self {
            Self::Call { name, args, .. } => {
                out.insert(name.clone());
                for arg in args {
                    arg.collect_functions(out);
                }
            }
            Self::Unary { operand, .. } => operand.collect_functions(out),
            Self::Binary { left, right, .. } => {
                left.collect_functions(out);
                right.collect_functions(out);
            }
            _ => {}
        }
    }
}
