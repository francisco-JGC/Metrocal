import { useCallback, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { definitionQuery } from '@/features/methods/api/methods.queries';
import { toEngineInputs, toFormValue } from '@/features/methods/api/engine-values';
import { sessionQuery, useExecuteSession, useSaveInputs } from '../api/sessions.queries';
import type { Variable } from '@/features/methods/api/types';

/** Referencia estable para cuando todavía no hay datos. */
const EMPTY_VARIABLES: Variable[] = [];

/**
 * Captura de mediciones de una sesión.
 *
 * Reúne la sesión, la configuración del método del que procede y el estado
 * del formulario. La pantalla solo pinta; aquí vive el guardado automático,
 * la recuperación de un borrador y el envío al motor.
 */
export function useCaptureSession(sessionId: string) {
  const session = useQuery(sessionQuery(sessionId));
  const definition = useQuery({
    ...definitionQuery(session.data?.version_id ?? ''),
    enabled: Boolean(session.data?.version_id),
  });
  const save = useSaveInputs(sessionId);
  const execute = useExecuteSession(sessionId);

  const [rawValues, setRawValues] = useState<Record<string, string>>({});
  const [restoredFrom, setRestoredFrom] = useState<string | null>(null);
  const [savedAt, setSavedAt] = useState<string | null>(null);

  // Las mediciones guardadas se recuperan al abrir la sesión. Se ajusta el
  // estado durante el render, que es el patrón recomendado al sincronizar con
  // datos que llegan: un efecto provocaría un render en cascada.
  if (session.data && restoredFrom !== session.data.id) {
    const restored: Record<string, string> = {};
    for (const [key, value] of Object.entries(session.data.inputs)) {
      restored[key] = toFormValue(value);
    }
    setRestoredFrom(session.data.id);
    setRawValues(restored);
  }

  const inputVariables = useMemo(
    () => (definition.data?.variables ?? EMPTY_VARIABLES).filter((v) => v.role === 'input'),
    [definition.data?.variables],
  );

  const capturedCount = useMemo(
    () => inputVariables.filter((variable) => (rawValues[variable.key] ?? '').trim() !== '').length,
    [inputVariables, rawValues],
  );

  const setValue = useCallback((key: string, value: string) => {
    setRawValues((previous) => ({ ...previous, [key]: value }));
  }, []);

  const saveDraft = useCallback(() => {
    save.mutate(toEngineInputs(inputVariables, rawValues), {
      onSuccess: () => setSavedAt(new Date().toLocaleTimeString('es-MX')),
    });
  }, [save, inputVariables, rawValues]);

  return {
    session,
    definition,
    inputVariables,
    rawValues,
    setValue,
    saveDraft,
    savedAt,
    saving: save.isPending,
    capturedCount,
    totalCount: inputVariables.length,
    execute: execute.mutate,
    executing: execute.isPending,
    run: execute.data ?? null,
    executionError: execute.error,
  };
}
