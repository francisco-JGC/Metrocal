import { describe, expect, it } from 'vitest';

import { engineKey, toEngineInputs, toEngineValue, toFormValue } from './engine-values';
import type { Variable } from './types';

// Variable mínima para las pruebas; solo importan la clave y el tipo.
function variable(overrides: Partial<Variable>): Variable {
  return {
    key: 'x',
    role: 'input',
    data_type: 'number',
    required: false,
    pending_approval: false,
    display_order: 0,
    ...overrides,
  };
}

describe('toEngineValue', () => {
  it('nunca convierte un campo vacío en cero', () => {
    expect(toEngineValue(variable({}), '')).toEqual({ kind: 'missing' });
    expect(toEngineValue(variable({ data_type: 'number_array' }), '')).toEqual({
      kind: 'missing',
    });
  });

  it('convierte una serie separada por comas en un arreglo de números', () => {
    expect(toEngineValue(variable({ data_type: 'number_array' }), '200, 200.01, 199.99')).toEqual({
      kind: 'array',
      value: [
        { kind: 'number', value: 200 },
        { kind: 'number', value: 200.01 },
        { kind: 'number', value: 199.99 },
      ],
    });
  });

  it('una columna de bloque se captura como serie aunque su tipo sea number', () => {
    const column = variable({ key: 'indicacion', block_name: 'repetibilidad' });
    expect(toEngineValue(column, '200\n200.01')).toEqual({
      kind: 'array',
      value: [
        { kind: 'number', value: 200 },
        { kind: 'number', value: 200.01 },
      ],
    });
  });

  it('un elemento ilegible queda ausente, no se vuelve cero', () => {
    expect(toEngineValue(variable({ data_type: 'number_array' }), '200, abc')).toEqual({
      kind: 'array',
      value: [{ kind: 'number', value: 200 }, { kind: 'missing' }],
    });
  });
});

describe('engineKey y toEngineInputs', () => {
  it('publica las columnas de bloque con su nombre calificado', () => {
    const column = variable({ key: 'indicacion', block_name: 'repetibilidad' });
    expect(engineKey(column)).toBe('repetibilidad__indicacion');
    const inputs = toEngineInputs([column], { repetibilidad__indicacion: '1, 2' });
    expect(Object.keys(inputs)).toEqual(['repetibilidad__indicacion']);
    expect(inputs.repetibilidad__indicacion?.kind).toBe('array');
  });
});

describe('toFormValue', () => {
  it('reconstruye la serie como texto editable', () => {
    expect(
      toFormValue({
        kind: 'array',
        value: [
          { kind: 'number', value: 200 },
          { kind: 'number', value: 200.01 },
        ],
      }),
    ).toBe('200, 200.01');
  });
});
