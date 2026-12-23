import { useFormulaPreview } from '../hooks/use-formula-preview';

/** Ecuación KaTeX de una fórmula del DSL (solo lectura, nunca cálculo). */
export function Equation({ formula }: { formula: string }) {
  const container = useFormulaPreview(formula);
  return <div ref={container} className="overflow-x-auto py-1 text-sm" />;
}
