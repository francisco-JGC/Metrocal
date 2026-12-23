//! Grafo dirigido de dependencias entre variables.
//!
//! Se construye a partir de las referencias de cada formula. Permite detectar
//! referencias no resueltas, dependencias circulares y obtener un orden
//! topologico **determinista**: ante empates se respeta el orden de
//! declaracion, de modo que dos ejecuciones de la misma definicion producen
//! exactamente la misma secuencia de operaciones.

use indexmap::IndexMap;

use crate::error::DefinitionError;

/// Grafo de dependencias de una definicion de metodo.
#[derive(Debug, Clone, Default)]
pub struct DependencyGraph {
    /// Dependencias directas de cada variable, en orden de declaracion.
    edges: IndexMap<String, Vec<String>>,
}

impl DependencyGraph {
    /// Crea un grafo vacio.
    #[must_use]
    pub fn new() -> Self {
        Self::default()
    }

    /// Declara una variable y sus dependencias directas.
    ///
    /// Las dependencias repetidas se descartan conservando el orden de la
    /// primera aparicion: una formula que menciona dos veces la misma
    /// variable depende de ella una sola vez. Sin esta deduplicacion el
    /// grado de entrada quedaba inflado y el orden topologico reportaba un
    /// ciclo inexistente.
    pub fn add(&mut self, name: impl Into<String>, dependencies: Vec<String>) {
        let mut unique: Vec<String> = Vec::with_capacity(dependencies.len());
        for dependency in dependencies {
            if !unique.contains(&dependency) {
                unique.push(dependency);
            }
        }
        self.edges.insert(name.into(), unique);
    }

    /// Variables declaradas, en orden de declaracion.
    #[must_use]
    pub fn names(&self) -> Vec<&str> {
        self.edges.keys().map(String::as_str).collect()
    }

    /// Dependencias directas de una variable.
    #[must_use]
    pub fn dependencies_of(&self, name: &str) -> Option<&[String]> {
        self.edges.get(name).map(Vec::as_slice)
    }

    /// Variables que dependen, directa o indirectamente, de `name`.
    ///
    /// Base del recalculo incremental: al cambiar una medicion solo deben
    /// recalcularse estas variables.
    #[must_use]
    pub fn dependents_of(&self, name: &str) -> Vec<&str> {
        let mut affected: Vec<&str> = Vec::new();
        let mut changed = true;
        while changed {
            changed = false;
            for (variable, dependencies) in &self.edges {
                if affected.contains(&variable.as_str()) {
                    continue;
                }
                let touched = dependencies
                    .iter()
                    .any(|dep| dep == name || affected.contains(&dep.as_str()));
                if touched {
                    affected.push(variable.as_str());
                    changed = true;
                }
            }
        }
        affected
    }

    /// Orden topologico determinista.
    ///
    /// Devuelve [`DefinitionError::CircularDependency`] con el ciclo concreto
    /// cuando el grafo no es aciclico.
    pub fn topological_order(&self) -> Result<Vec<String>, DefinitionError> {
        // El grado de entrada de una variable es el numero de dependencias
        // declaradas que existen dentro del grafo.
        let mut in_degree: IndexMap<&str, usize> = self
            .edges
            .iter()
            .map(|(name, dependencies)| {
                let count = dependencies
                    .iter()
                    .filter(|d| self.edges.contains_key(*d))
                    .count();
                (name.as_str(), count)
            })
            .collect();

        let mut ready: Vec<&str> = in_degree
            .iter()
            .filter(|(_, degree)| **degree == 0)
            .map(|(name, _)| *name)
            .collect();

        let mut order: Vec<String> = Vec::with_capacity(self.edges.len());
        let mut cursor = 0usize;

        while cursor < ready.len() {
            let Some(current) = ready.get(cursor).copied() else {
                break;
            };
            cursor += 1;
            order.push(current.to_owned());

            // Se recorre en orden de declaracion para que el resultado sea estable.
            for (name, dependencies) in &self.edges {
                if !dependencies.iter().any(|d| d == current) {
                    continue;
                }
                if let Some(degree) = in_degree.get_mut(name.as_str())
                    && *degree > 0
                {
                    *degree -= 1;
                    if *degree == 0 {
                        ready.push(name.as_str());
                    }
                }
            }
        }

        if order.len() == self.edges.len() {
            return Ok(order);
        }

        Err(DefinitionError::CircularDependency {
            path: self.find_cycle(),
        })
    }

    /// Reconstruye un ciclo concreto para poder reportarlo al usuario.
    ///
    /// Solo se invoca en la ruta de error. La profundidad del recorrido esta
    /// acotada por el numero de variables de la definicion.
    fn find_cycle(&self) -> Vec<String> {
        let mut state: IndexMap<&str, VisitState> = self
            .edges
            .keys()
            .map(|n| (n.as_str(), VisitState::Unvisited))
            .collect();
        let mut stack: Vec<&str> = Vec::new();

        for start in self.edges.keys() {
            if let Some(found) = self.visit(start.as_str(), &mut state, &mut stack) {
                return found;
            }
        }
        Vec::new()
    }

    fn visit<'a>(
        &'a self,
        node: &'a str,
        state: &mut IndexMap<&'a str, VisitState>,
        stack: &mut Vec<&'a str>,
    ) -> Option<Vec<String>> {
        match state.get(node) {
            Some(VisitState::Done) => return None,
            Some(VisitState::InProgress) => {
                let start = stack.iter().position(|n| *n == node).unwrap_or(0);
                let mut cycle: Vec<String> = stack
                    .get(start..)
                    .unwrap_or_default()
                    .iter()
                    .map(|n| (*n).to_owned())
                    .collect();
                cycle.push(node.to_owned());
                return Some(cycle);
            }
            _ => {}
        }

        state.insert(node, VisitState::InProgress);
        stack.push(node);

        if let Some(dependencies) = self.edges.get(node) {
            for dependency in dependencies {
                if !self.edges.contains_key(dependency.as_str()) {
                    continue;
                }
                if let Some(found) = self.visit(dependency.as_str(), state, stack) {
                    return Some(found);
                }
            }
        }

        stack.pop();
        state.insert(node, VisitState::Done);
        None
    }
}

/// Estado de visita usado en la deteccion de ciclos.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum VisitState {
    /// Sin visitar.
    Unvisited,
    /// En la pila de recorrido actual.
    InProgress,
    /// Completamente explorado.
    Done,
}

#[cfg(test)]
mod tests {
    use super::*;

    fn graph(entries: &[(&str, &[&str])]) -> DependencyGraph {
        let mut g = DependencyGraph::new();
        for (name, deps) in entries {
            g.add(*name, deps.iter().map(|d| (*d).to_owned()).collect());
        }
        g
    }

    #[test]
    fn orders_respecting_dependencies() {
        let g = graph(&[
            ("resultado", &["media"]),
            ("media", &["l1", "l2"]),
            ("l1", &[]),
            ("l2", &[]),
        ]);
        let order = g.topological_order().expect("grafo aciclico");
        let position = |name: &str| order.iter().position(|n| n == name).unwrap_or(usize::MAX);
        assert!(position("l1") < position("media"));
        assert!(position("l2") < position("media"));
        assert!(position("media") < position("resultado"));
    }

    #[test]
    fn the_order_is_deterministic() {
        let g = graph(&[("c", &["a", "b"]), ("a", &[]), ("b", &[])]);
        let first = g.topological_order().expect("aciclico");
        for _ in 0..20 {
            assert_eq!(g.topological_order().expect("aciclico"), first);
        }
    }

    #[test]
    fn detects_circular_dependencies() {
        let g = graph(&[("a", &["b"]), ("b", &["c"]), ("c", &["a"])]);
        match g.topological_order() {
            Err(DefinitionError::CircularDependency { path }) => {
                assert!(
                    path.len() >= 3,
                    "el ciclo debe reportarse completo: {path:?}"
                );
                assert_eq!(path.first(), path.last());
            }
            other => panic!("se esperaba un ciclo, se obtuvo {other:?}"),
        }
    }

    #[test]
    fn detects_self_references() {
        let g = graph(&[("a", &["a"])]);
        assert!(matches!(
            g.topological_order(),
            Err(DefinitionError::CircularDependency { .. })
        ));
    }

    #[test]
    fn a_repeated_dependency_does_not_fabricate_a_cycle() {
        // `si((x == ""), "", (x - y))` menciona `x` dos veces: la variable
        // depende de `x` una sola vez y el orden topologico debe existir.
        let g = graph(&[("x", &[]), ("y", &[]), ("d", &["x", "x", "y"])]);
        let order = g.topological_order().expect("orden topologico");
        assert_eq!(order, vec!["x", "y", "d"]);
        assert_eq!(
            g.dependencies_of("d"),
            Some(&["x".to_owned(), "y".to_owned()][..])
        );
    }

    #[test]
    fn computes_the_set_affected_by_a_change() {
        let g = graph(&[
            ("l1", &[]),
            ("media", &["l1", "l2"]),
            ("l2", &[]),
            ("error", &["media"]),
        ]);
        let mut affected = g.dependents_of("l1");
        affected.sort_unstable();
        assert_eq!(affected, vec!["error", "media"]);
        assert!(g.dependents_of("error").is_empty());
    }
}
