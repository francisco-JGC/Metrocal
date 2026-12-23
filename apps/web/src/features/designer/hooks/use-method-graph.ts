import { useMemo } from 'react';
import type { Edge, Node } from '@xyflow/react';
import { engineKey } from '@/features/methods/api/engine-values';
import type { Definition, Variable } from '@/features/methods/api/types';

/** Nodo del grafo con la variable que representa. */
export interface MethodNodeData extends Record<string, unknown> {
  variable: Variable;
  qualified: string;
}

/**
 * Comprueba si una fórmula menciona un identificador completo (no como
 * subcadena de otro). Es el mismo criterio que aplica el backend.
 */
function mentions(formula: string, key: string): boolean {
  let index = formula.indexOf(key);
  while (index !== -1) {
    const before = index === 0 ? '' : (formula[index - 1] ?? '');
    const after = formula[index + key.length] ?? '';
    const isWordChar = (ch: string) => /[A-Za-z0-9_]/.test(ch);
    if (!isWordChar(before) && !isWordChar(after)) return true;
    index = formula.indexOf(key, index + 1);
  }
  return false;
}

/**
 * Grafo de dependencias REALES del método: una arista A → B significa que la
 * fórmula de B referencia a A (por su nombre simple dentro del mismo bloque o
 * por su nombre calificado desde cualquier otra fórmula). Es el mismo grafo
 * que ordena la ejecución en el motor, no una decoración.
 */
export function useMethodGraph(definition: Definition | undefined, focus: string | null) {
  return useMemo(() => {
    if (!definition) return { nodes: [] as Node<MethodNodeData>[], edges: [] as Edge[] };

    const variables = definition.variables;
    const byQualified = new Map(variables.map((v) => [engineKey(v), v]));

    // --- aristas: dependencias extraídas de las fórmulas -------------------
    const edges: Edge[] = [];
    const dependencies = new Map<string, string[]>();
    for (const variable of variables) {
      const target = engineKey(variable);
      const formula = variable.formula ?? '';
      if (!formula) {
        dependencies.set(target, []);
        continue;
      }
      const found: string[] = [];
      for (const candidate of variables) {
        const qualified = engineKey(candidate);
        if (qualified === target) continue;
        const sameBlock = candidate.block_name && candidate.block_name === variable.block_name;
        const mentioned =
          (candidate.block_name && mentions(formula, qualified)) ||
          (sameBlock && mentions(formula, candidate.key)) ||
          (!candidate.block_name && mentions(formula, candidate.key));
        if (mentioned) found.push(qualified);
      }
      dependencies.set(target, found);
    }

    // --- foco opcional: solo el vecindario de una variable ------------------
    let visible: Set<string> | null = null;
    if (focus && byQualified.has(focus)) {
      visible = new Set([focus]);
      for (const [target, deps] of dependencies) {
        if (deps.includes(focus)) visible.add(target);
      }
      for (const dep of dependencies.get(focus) ?? []) visible.add(dep);
    }

    // --- profundidad topológica para el trazado ----------------------------
    const depth = new Map<string, number>();
    const resolve = (key: string, trail: Set<string>): number => {
      const memo = depth.get(key);
      if (memo !== undefined) return memo;
      if (trail.has(key)) return 0; // ciclo: lo reporta el motor, aquí solo trazado
      trail.add(key);
      const deps = dependencies.get(key) ?? [];
      const value = deps.length === 0 ? 0 : 1 + Math.max(...deps.map((d) => resolve(d, trail)));
      depth.set(key, value);
      return value;
    };
    for (const key of dependencies.keys()) resolve(key, new Set());

    // --- nodos por columnas de profundidad ----------------------------------
    const columns = new Map<number, string[]>();
    for (const [key, level] of depth) {
      if (visible && !visible.has(key)) continue;
      const column = columns.get(level) ?? [];
      column.push(key);
      columns.set(level, column);
    }

    const nodes: Node<MethodNodeData>[] = [];
    for (const [level, keys] of columns) {
      keys.sort();
      keys.forEach((key, index) => {
        const variable = byQualified.get(key);
        if (!variable) return;
        nodes.push({
          id: key,
          position: { x: level * 230, y: index * 56 },
          data: { variable, qualified: key },
          type: 'variable',
        });
      });
    }
    for (const [target, deps] of dependencies) {
      if (visible && !visible.has(target)) continue;
      for (const dep of deps) {
        if (visible && !visible.has(dep)) continue;
        edges.push({
          id: `${dep}->${target}`,
          source: dep,
          target,
          animated: false,
        });
      }
    }
    return { nodes, edges };
  }, [definition, focus]);
}
