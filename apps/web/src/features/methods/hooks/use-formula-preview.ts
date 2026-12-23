import { useEffect, useMemo, useRef } from 'react';
import katex from 'katex';
import type { EngineFunction, Variable } from '../api/types';

/**
 * Convierte una expresión del DSL en LaTeX.
 *
 * Es una ayuda de lectura, no una segunda implementación del lenguaje: lo que
 * no encaja en los patrones conocidos se muestra tal cual. **Nunca** se usa
 * para calcular.
 */
export function toLatex(expression: string): string {
  return expression
    .replace(/\braiz\(([^()]*)\)/g, '\\sqrt{$1}')
    .replace(/\bpotencia\(([^,]*),([^()]*)\)/g, '{$1}^{$2}')
    .replace(/\bpromedio\(/g, '\\mathrm{promedio}(')
    .replace(/\bdesv_est_muestral\(/g, 's(')
    .replace(/\bsuma_cuadrados\(/g, '\\sum{}^2(')
    .replace(/\bbuscar_v\(/g, '\\mathrm{buscar}(')
    .replace(/\*/g, ' \\cdot ')
    .replace(/<=/g, ' \\leq ')
    .replace(/>=/g, ' \\geq ')
    .replace(/!=/g, ' \\neq ')
    .replace(/_/g, '\\_');
}

/**
 * Renderiza la vista matemática de una expresión en un elemento del DOM.
 *
 * KaTeX escribe directamente en el DOM, de modo que es un sistema externo y
 * el efecto está justificado. Con `throwOnError: false` una expresión no
 * representable se muestra en rojo en lugar de romper la página.
 */
export function useFormulaPreview(expression: string) {
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!containerRef.current) return;
    katex.render(toLatex(expression) || ' ', containerRef.current, {
      throwOnError: false,
      displayMode: true,
    });
  }, [expression]);

  return containerRef;
}

/**
 * Sugerencias de autocompletado del editor: las variables de la versión y las
 * funciones que el motor sabe ejecutar, ni una más.
 */
export function useFormulaSuggestions(
  variables: Variable[],
  functions: EngineFunction[],
  currentKey?: string,
) {
  return useMemo(
    () => ({
      variables: variables.filter((variable) => variable.key !== currentKey),
      functions,
    }),
    [variables, functions, currentKey],
  );
}
