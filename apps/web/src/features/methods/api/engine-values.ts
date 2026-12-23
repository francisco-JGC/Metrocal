import type { EngineValue, Variable } from './types';

/**
 * Traduce lo que el usuario escribió al valor etiquetado que espera el motor.
 *
 * Regla que no se negocia: **un campo vacío es un dato ausente, nunca un
 * cero**. El motor distingue los dos de forma estricta y el certificado
 * también.
 */
export function toEngineValue(variable: Variable, raw: string | undefined): EngineValue {
  const text = (raw ?? '').trim();
  if (text === '') {
    return { kind: 'missing' };
  }
  if (variable.data_type === 'number') {
    const parsed = Number(text);
    // Un número ilegible tampoco se convierte en cero: se marca ausente para
    // que el motor y la traza lo registren como tal.
    return Number.isFinite(parsed) ? { kind: 'number', value: parsed } : { kind: 'missing' };
  }
  if (variable.data_type === 'boolean') {
    return { kind: 'boolean', value: text.toLowerCase() === 'verdadero' || text === 'true' };
  }
  return { kind: 'text', value: text };
}

/** Construye el mapa de entradas del motor a partir del formulario. */
export function toEngineInputs(
  variables: Variable[],
  rawValues: Record<string, string>,
): Record<string, EngineValue> {
  const inputs: Record<string, EngineValue> = {};
  for (const variable of variables) {
    inputs[variable.key] = toEngineValue(variable, rawValues[variable.key]);
  }
  return inputs;
}

/** Texto editable a partir de un valor ya guardado. */
export function toFormValue(value: EngineValue | undefined): string {
  if (!value) return '';
  if (value.kind === 'number' || value.kind === 'text') return String(value.value);
  if (value.kind === 'boolean') return value.value ? 'verdadero' : 'falso';
  return '';
}
