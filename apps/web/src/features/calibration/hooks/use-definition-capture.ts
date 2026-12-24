import { useCallback, useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { definitionQuery, useLaboratoryRun } from '@/features/methods/api/methods.queries';
import { apiRequest } from '@/lib/api-client';
import { enqueueLatest } from '@/offline/outbox';
import { drainOutbox } from '@/offline/sync';
import { toFormValue } from '@/features/methods/api/engine-values';
import type { Block, Definition, EngineValue, Session, Variable } from '@/features/methods/api/types';

/** Fila de captura de un bloque: valor textual por columna. */
export type BlockRow = Record<string, string>;

/** Estado de captura persistible (autoguardado local). */
interface CaptureState {
  scalars: Record<string, string>;
  rows: Record<string, BlockRow[]>;
  /** Identificación administrativa: viaja a la sesión y al certificado. */
  admin: Record<string, string>;
  /** Sesión del servidor ya creada para esta captura (se reutiliza). */
  sessionId?: string;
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

  /** Copia las filas de un bloque a otro (p. ej. composición del punto
   * anterior, como el «Copiar calibración anterior» de la app de campo). */
  const copyBlockRows = useCallback((from: string, to: string) => {
    setState((prev) => ({
      ...prev,
      rows: { ...prev.rows, [to]: (prev.rows[from] ?? []).map((row) => ({ ...row })) },
    }));
  }, []);

  /** Reemplaza todas las filas de un bloque (p. ej. la lista de patrones en
   * uso, que se deriva de las composiciones y no se teclea a mano). */
  const replaceBlockRows = useCallback(
    (blockName: string, rows: Array<Record<string, string>>) => {
      setState((prev) => ({ ...prev, rows: { ...prev.rows, [blockName]: rows } }));
    },
    [],
  );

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

  /** Campos propios de la sesión; el resto de la identificación va a details. */
  const sessionBody = useCallback(() => {
    const admin = state.admin ?? {};
    const details: Record<string, string> = {};
    for (const [key, value] of Object.entries(admin)) {
      if (!SESSION_FIELD_KEYS.has(key) && value.trim() !== '') details[key] = value.trim();
    }
    return {
      version_id: versionId,
      reference: admin['reference'] ?? '',
      instrument_code: admin['instrument_code'] ?? '',
      technician: admin['technician'] ?? '',
      client_name: admin['client_name'] ?? '',
      client_address: admin['client_address'] ?? '',
      certificate_number: admin['certificate_number'] ?? '',
      details,
      inputs: {},
    };
  }, [state.admin, versionId]);

  /**
   * Garantiza la sesión del servidor (una sola por captura, reutilizada).
   * Crear una sesión exige conexión; sin ella la captura sigue local y se
   * sincroniza en cuanto exista la sesión.
   */
  const ensureSession = useCallback(async (): Promise<string> => {
    if (state.sessionId) return state.sessionId;
    if (((state.admin ?? {})['reference'] ?? '').trim() === '') return '';
    if (!navigator.onLine) return '';
    const session = await apiRequest<{ id: string }>('/v1/sessions', {
      method: 'POST',
      body: sessionBody(),
    });
    setState((prev) => ({ ...prev, sessionId: session.id }));
    return session.id;
  }, [state.sessionId, state.admin, sessionBody]);

  /**
   * «Avanzar = guardar»: cada cambio de etapa deja las entradas en la cola
   * idempotente (gana la última) y se drena de inmediato si hay conexión.
   * Sin conexión, la operación espera en la cola (visible en el banner).
   */
  const syncStage = useCallback(async () => {
    try {
      const sessionId = await ensureSession();
      if (!sessionId) return;
      await enqueueLatest({
        operationId: `session-inputs-${sessionId}`,
        resourcePath: `/v1/sessions/${sessionId}/inputs`,
        method: 'PUT',
        payload: { inputs: buildInputs() },
      });
      void drainOutbox();
    } catch {
      // El guardado local ya protege la captura; el servidor llegará después.
    }
  }, [ensureSession, buildInputs]);

  /** Hidrata la captura desde una sesión guardada en el servidor. */
  const loadFromSession = useCallback(
    (session: Session) => {
      const scalars: Record<string, string> = {};
      for (const variable of scalarInputs) {
        const held = session.inputs[variable.key];
        if (held) scalars[variable.key] = toFormValue(held);
      }
      const rows: Record<string, BlockRow[]> = {};
      for (const { block, columns } of blocks) {
        const perColumn: Record<string, string[]> = {};
        let length = 0;
        for (const column of columns) {
          const held = session.inputs[`${block.name}__${column.key}`];
          if (held?.kind !== 'array') continue;
          const texts = held.value.map((element) =>
            element.kind === 'number' || element.kind === 'text' ? String(element.value) : '',
          );
          perColumn[column.key] = texts;
          length = Math.max(length, texts.length);
        }
        if (length === 0) continue;
        rows[block.name] = Array.from({ length }, (_, index) => {
          const row: BlockRow = {};
          for (const [column, texts] of Object.entries(perColumn)) {
            if (texts[index]) row[column] = texts[index];
          }
          return row;
        });
      }
      const admin: Record<string, string> = {
        reference: session.reference,
        instrument_code: session.instrument_code,
        technician: session.technician,
        client_name: session.client_name ?? '',
        client_address: session.client_address ?? '',
        certificate_number: session.certificate_number ?? '',
        ...session.details,
      };
      setState({ scalars, rows, admin, sessionId: session.id });
    },
    [scalarInputs, blocks],
  );

  /**
   * Procesa la calibración. Con identificación administrativa rellena se crea
   * una sesión real (referencia, cliente, número provisional…) y se ejecuta
   * sobre ella: el certificado imprimirá esos datos. Sin identificación, es
   * una ejecución de laboratorio.
   */
  const execute = useCallback(async () => {
    const inputs = buildInputs();
    const sessionId = await ensureSession();
    setReviewedSession(null);
    if (sessionId) {
      await apiRequest(`/v1/sessions/${sessionId}/inputs`, {
        method: 'PUT',
        body: { inputs },
      });
      execution.mutate({ version_id: versionId, inputs, session_id: sessionId });
      return;
    }
    execution.mutate({ version_id: versionId, inputs });
  }, [execution, versionId, buildInputs, ensureSession]);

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
    if (!state.sessionId) return;
    const reviewed = await apiRequest<Session>(`/v1/sessions/${state.sessionId}/review`, {
      method: 'POST',
      body: {},
    });
    setReviewedSession(reviewed);
  }, [state.sessionId]);

  return {
    definition,
    sessionId: state.sessionId ?? '',
    reviewedSession,
    review,
    syncStage,
    loadFromSession,
    scalarInputs,
    blocks,
    state,
    setScalar,
    setAdmin,
    setCell,
    addRow,
    copyBlockRows,
    replaceBlockRows,
    removeRow,
    execute,
    executing: execution.isPending,
    executionError: execution.error,
    run: execution.data ?? null,
    clearDraft,
  };
}
