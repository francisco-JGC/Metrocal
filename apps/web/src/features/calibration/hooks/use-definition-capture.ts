import { useCallback, useEffect, useMemo, useState } from 'react';
import type { Session } from '@/features/methods/api/types';
import { useQuery } from '@tanstack/react-query';
import { definitionQuery, useLaboratoryRun } from '@/features/methods/api/methods.queries';
import { apiRequest } from '@/lib/api-client';
import type { Block, Definition, EngineValue, Variable } from '@/features/methods/api/types';

/** Fila de captura de un bloque: valor textual por columna. */
export type BlockRow = Record<string, string>;

/** Estado de captura persistible (autoguardado local). */
interface CaptureState {
  scalars: Record<string, string>;
  rows: Record<string, BlockRow[]>;
  /** Identificación administrativa: viaja a la sesión y al certificado. */
  admin: Record<string, string>;
}

const EMPTY_STATE: CaptureState = { scalars: {}, rows: {}, admin: {} };

/** Claves administrativas que viajan como campos propios de la sesión; el
 * resto de la identificación va al mapa `details` y lo imprime el
 * certificado con su misma etiqueta. */
const SESSION_FIELD_KEYS = new Set([
  'reference',
  'certificate_number',
  'instrument_code',
  'technician',
  'client_name',
  'client_address',
]);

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
  const [sessionId, setSessionId] = useState('');
  const [reviewedSession, setReviewedSession] = useState<Session | null>(null);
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

  const setAdmin = useCallback((key: string, value: string) => {
    setState((prev) => ({ ...prev, admin: { ...prev.admin, [key]: value } }));
  }, []);

  /**
   * Procesa la calibración. Con identificación administrativa rellena se crea
   * una sesión real (referencia, cliente, número provisional…) y se ejecuta
   * sobre ella: el certificado imprimirá esos datos. Sin identificación, es
   * una ejecución de laboratorio.
   */
  const execute = useCallback(async () => {
    const admin = state.admin ?? {};
    const inputs = buildInputs();
    if ((admin['reference'] ?? '').trim() !== '') {
      // Identificación del instrumento y del servicio: viaja con su etiqueta
      // al certificado (Marca, Serie, Rango de medida…), jamás se inventa.
      const details: Record<string, string> = {};
      for (const [key, value] of Object.entries(admin)) {
        if (!SESSION_FIELD_KEYS.has(key) && value.trim() !== '') details[key] = value.trim();
      }
      const session = await apiRequest<{ id: string }>('/v1/sessions', {
        method: 'POST',
        body: {
          version_id: versionId,
          reference: admin['reference'] ?? '',
          instrument_code: admin['instrument_code'] ?? '',
          technician: admin['technician'] ?? '',
          client_name: admin['client_name'] ?? '',
          client_address: admin['client_address'] ?? '',
          certificate_number: admin['certificate_number'] ?? '',
          details,
          inputs: {},
        },
      });
      setSessionId(session.id);
      setReviewedSession(null);
      await apiRequest(`/v1/sessions/${session.id}/inputs`, {
        method: 'PUT',
        body: { inputs },
      });
      execution.mutate({ version_id: versionId, inputs, session_id: session.id });
      return;
    }
    setSessionId('');
    setReviewedSession(null);
    execution.mutate({ version_id: versionId, inputs });
  }, [execution, versionId, buildInputs, state.admin]);

  const clearDraft = useCallback(() => {
    setState(EMPTY_STATE);
    try {
      localStorage.removeItem(storageKey(versionId));
    } catch {
      // Sin almacenamiento local no hay nada que limpiar.
    }
  }, [versionId]);

  /** Revisión del metrólogo: sella la sesión y asigna número de la serie. */
  const review = useCallback(async () => {
    if (!sessionId) return;
    const reviewed = await apiRequest<Session>(`/v1/sessions/${sessionId}/review`, {
      method: 'POST',
      body: {},
    });
    setReviewedSession(reviewed);
  }, [sessionId]);

  return {
    definition,
    sessionId,
    reviewedSession,
    review,
    scalarInputs,
    blocks,
    state,
    setScalar,
    setAdmin,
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
