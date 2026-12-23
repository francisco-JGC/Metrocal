import { useCallback, useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { definitionQuery, useLaboratoryRun } from '@/features/methods/api/methods.queries';
import type { Block, Definition, EngineValue, Variable } from '@/features/methods/api/types';

/** Fila de captura de un bloque: valor textual por columna. */
export type BlockRow = Record<string, string>;

/** Estado de captura persistible (autoguardado local). */
interface CaptureState {
  scalars: Record<string, string>;
  rows: Record<string, BlockRow[]>;
}

const EMPTY_STATE: CaptureState = { scalars: {}, rows: {} };

function storageKey(versionId: string): string {
  return `metrocal.captura.${versionId}`;
}

/** Celda de captura a valor del motor: vacío es ausente, nunca cero. */
function cellToEngineValue(variable: Variable, raw: string | undefined): EngineValue {
  const text = (raw ?? '').trim();
  if (text === '') return { kind: 'missing' };
  if (variable.data_type === 'text') return { kind: 'text', value: text };
  const parsed = Number(text);
  return Number.isFinite(parsed) ? { kind: 'number', value: parsed } : { kind: 'missing' };
}

/**
 * Captura de una calibración dirigida por la definición del método: entradas
 * escalares agrupadas y un bloque repetible por tabla, con filas dinámicas
 * donde el método lo permite y cuadrícula fija donde la hoja original la
 * tiene. El borrador se autoguarda localmente por versión.
 */
export function useDefinitionCapture(versionId: string) {
  const definition = useQuery(definitionQuery(versionId));
  const execution = useLaboratoryRun();
  // El borrador guardado se restaura al montar, con inicializacion perezosa:
  // asi no hay un render extra ni estados intermedios visibles.
  const [state, setState] = useState<CaptureState>(() => {
    try {
      const saved = localStorage.getItem(storageKey(versionId));
      if (saved) return JSON.parse(saved) as CaptureState;
    } catch {
      // Un borrador ilegible no debe impedir capturar de cero.
    }
    return EMPTY_STATE;
  });

  // --- autoguardado local: sincroniza con el almacenamiento externo ---------
  useEffect(() => {
    try {
      localStorage.setItem(storageKey(versionId), JSON.stringify(state));
    } catch {
      // Sin almacenamiento local se sigue capturando en memoria.
    }
  }, [versionId, state]);

  const data: Definition | undefined = definition.data;

  /** Entradas escalares (sin bloque), en su orden declarado. */
  const scalarInputs = useMemo(
    () =>
      (data?.variables ?? []).filter(
        (variable) => variable.role === 'input' && !variable.block_name,
      ),
    [data?.variables],
  );

  /** Bloques con sus columnas, en su orden declarado. */
  const blocks = useMemo(() => {
    const declared: Block[] = data?.blocks ?? [];
    return declared.map((block) => ({
      block,
      columns: (data?.variables ?? []).filter((v) => v.block_name === block.name),
      /** Cuadrícula fija: siempre se muestran (y envían) todas las filas. */
      fixedGrid: block.min_rows > 0 && block.min_rows === block.max_rows,
    }));
  }, [data?.blocks, data?.variables]);

  const setScalar = useCallback((key: string, value: string) => {
    setState((prev) => ({ ...prev, scalars: { ...prev.scalars, [key]: value } }));
  }, []);

  const setCell = useCallback((blockName: string, row: number, column: string, value: string) => {
    setState((prev) => {
      const rows = [...(prev.rows[blockName] ?? [])];
      while (rows.length <= row) rows.push({});
      rows[row] = { ...rows[row], [column]: value };
      return { ...prev, rows: { ...prev.rows, [blockName]: rows } };
    });
  }, []);

  const addRow = useCallback((blockName: string) => {
    setState((prev) => ({
      ...prev,
      rows: { ...prev.rows, [blockName]: [...(prev.rows[blockName] ?? []), {}] },
    }));
  }, []);

  const removeRow = useCallback((blockName: string, row: number) => {
    setState((prev) => ({
      ...prev,
      rows: {
        ...prev.rows,
        [blockName]: (prev.rows[blockName] ?? []).filter((_, index) => index !== row),
      },
    }));
  }, []);

  /** Construye las entradas del motor desde la captura actual. */
  const buildInputs = useCallback((): Record<string, EngineValue> => {
    const inputs: Record<string, EngineValue> = {};
    for (const variable of scalarInputs) {
      inputs[variable.key] = cellToEngineValue(variable, state.scalars[variable.key]);
    }
    for (const { block, columns, fixedGrid } of blocks) {
      const captured = state.rows[block.name] ?? [];
      const length = fixedGrid
        ? block.min_rows
        : captured.filter((row) => Object.values(row).some((v) => v.trim() !== '')).length;
      for (const column of columns) {
        if (column.role !== 'input') continue;
        const cells: EngineValue[] = [];
        for (let index = 0; index < length; index += 1) {
          cells.push(cellToEngineValue(column, captured[index]?.[column.key]));
        }
        inputs[`${block.name}__${column.key}`] = { kind: 'array', value: cells };
      }
    }
    return inputs;
  }, [scalarInputs, blocks, state]);

  const execute = useCallback(() => {
    execution.mutate({ version_id: versionId, inputs: buildInputs() });
  }, [execution, versionId, buildInputs]);

  const clearDraft = useCallback(() => {
    setState(EMPTY_STATE);
    try {
      localStorage.removeItem(storageKey(versionId));
    } catch {
      // Sin almacenamiento local no hay nada que limpiar.
    }
  }, [versionId]);

  return {
    definition,
    scalarInputs,
    blocks,
    state,
    setScalar,
    setCell,
    addRow,
    removeRow,
    execute,
    executing: execution.isPending,
    executionError: execution.error,
    run: execution.data ?? null,
    clearDraft,
  };
}
