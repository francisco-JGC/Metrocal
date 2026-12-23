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
  if (variable.data_type === 'number_array' || variable.block_name) {
    // Serie de mediciones: una por línea o separadas por coma/punto y coma.
    // Un elemento ilegible queda ausente, jamás se sustituye por cero.
    const elements = text
      .split(/[\n,;]+/)
      .map((piece) => piece.trim())
      .filter((piece) => piece !== '')
      .map((piece): EngineValue => {
        const parsed = Number(piece);
        return Number.isFinite(parsed) ? { kind: 'number', value: parsed } : { kind: 'missing' };
      });
    return elements.length > 0 ? { kind: 'array', value: elements } : { kind: 'missing' };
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
    // Una columna de bloque se publica con su nombre calificado: así la
    // distingue el motor de una homónima de otro bloque o de un escalar.
    const key = engineKey(variable);
    inputs[key] = toEngineValue(variable, rawValues[key] ?? rawValues[variable.key]);
  }
  return inputs;
}

/** Nombre con el que el motor identifica la variable. */
export function engineKey(variable: Variable): string {
  return variable.block_name ? `${variable.block_name}__${variable.key}` : variable.key;
}

/** Texto editable a partir de un valor ya guardado. */
export function toFormValue(value: EngineValue | undefined): string {
  if (!value) return '';
  if (value.kind === 'number' || value.kind === 'text') return String(value.value);
  if (value.kind === 'boolean') return value.value ? 'verdadero' : 'falso';
  if (value.kind === 'array') {
    return value.value
      .map((element) => (element.kind === 'number' ? String(element.value) : ''))
      .join(', ');
  }
  return '';
}
