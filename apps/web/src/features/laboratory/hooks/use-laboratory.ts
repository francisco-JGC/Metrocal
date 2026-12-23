import { useCallback, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  definitionQuery,
  runsQuery,
  useLaboratoryRun,
} from '@/features/methods/api/methods.queries';
import { toEngineInputs } from '@/features/methods/api/engine-values';
import { apiRequest } from '@/lib/api-client';
import type { Difference, Run } from '@/features/methods/api/types';
import type { Variable } from '@/features/methods/api/types';

/** Referencia estable para cuando todavía no hay datos. */
const EMPTY_VARIABLES: Variable[] = [];

interface ComparisonState {
  against: Run;
  differences: Difference[];
}

/**
 * Laboratorio de pruebas: ejecutar una versión sin crear una calibración
 * oficial, y contrastar el resultado con ejecuciones anteriores.
 *
 * Toda la lógica vive aquí; la pantalla solo dibuja.
 */
export function useLaboratory(versionId: string) {
  const definition = useQuery(definitionQuery(versionId));
  const history = useQuery(runsQuery(versionId));
  const execution = useLaboratoryRun();

  const [rawValues, setRawValues] = useState<Record<string, string>>({});
  const [comparison, setComparison] = useState<ComparisonState | null>(null);

  const inputVariables = useMemo(
    () => (definition.data?.variables ?? EMPTY_VARIABLES).filter((v) => v.role === 'input'),
    [definition.data?.variables],
  );

  const setValue = useCallback((key: string, value: string) => {
    setRawValues((previous) => ({ ...previous, [key]: value }));
  }, []);

  const execute = useCallback(() => {
    setComparison(null);
    execution.mutate({
      version_id: versionId,
      inputs: toEngineInputs(inputVariables, rawValues),
    });
  }, [execution, versionId, inputVariables, rawValues]);

  /** Contrasta la ejecución actual con una anterior. */
  const compareWith = useCallback(
    async (previous: Run) => {
      const current = execution.data;
      if (!current) return;
      const response = await apiRequest<{ differences: Difference[] }>(
        `/v1/runs/compare?before=${previous.id}&after=${current.id}`,
      );
      setComparison({ against: previous, differences: response.differences });
    },
    [execution.data],
  );

  return {
    definition,
    history,
    inputVariables,
    rawValues,
    setValue,
    execute,
    executing: execution.isPending,
    executionError: execution.error,
    currentRun: execution.data ?? null,
    comparison,
    compareWith,
  };
}
