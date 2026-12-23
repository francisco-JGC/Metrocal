import { queryOptions, useMutation, useQueryClient } from '@tanstack/react-query';
import { apiRequest } from '@/lib/api-client';
import type {
  Definition,
  DependencyImpact,
  EngineFunction,
  Method,
  Run,
  ValidationReport,
  Variable,
  Version,
} from './types';

interface Collection<T> {
  items: T[];
}

/** Catálogo de métodos. */
export const methodsQuery = queryOptions({
  queryKey: ['methods'] as const,
  queryFn: ({ signal }) => apiRequest<Collection<Method>>('/v1/methods', { signal }),
  staleTime: 30_000,
});

/** Versiones de un método. */
export function versionsQuery(code: string) {
  return queryOptions({
    queryKey: ['methods', code, 'versions'] as const,
    queryFn: ({ signal }) =>
      apiRequest<Collection<Version>>(`/v1/methods/${encodeURIComponent(code)}/versions`, {
        signal,
      }),
    enabled: code.length > 0,
  });
}

/** Definición completa de una versión. */
export function definitionQuery(versionId: string) {
  return queryOptions({
    queryKey: ['versions', versionId] as const,
    queryFn: ({ signal }) => apiRequest<Definition>(`/v1/versions/${versionId}`, { signal }),
    enabled: versionId.length > 0,
  });
}

/** Catálogo de funciones autorizadas del motor. */
export const functionCatalogQuery = queryOptions({
  queryKey: ['engine', 'functions'] as const,
  queryFn: ({ signal }) =>
    apiRequest<Collection<EngineFunction>>('/v1/catalog/functions', { signal }),
  // El catálogo solo cambia al desplegar un motor nuevo.
  staleTime: 10 * 60_000,
});

/** Ejecuciones de una versión. */
export function runsQuery(versionId: string) {
  return queryOptions({
    queryKey: ['versions', versionId, 'runs'] as const,
    queryFn: ({ signal }) =>
      apiRequest<Collection<Run>>(`/v1/versions/${versionId}/runs`, { signal }),
    enabled: versionId.length > 0,
  });
}

/** Una ejecución concreta. */
export function runQuery(runId: string) {
  return queryOptions({
    queryKey: ['runs', runId] as const,
    queryFn: ({ signal }) => apiRequest<Run>(`/v1/runs/${runId}`, { signal }),
    enabled: runId.length > 0,
  });
}

/** Impacto de tocar una variable. */
export function impactQuery(versionId: string, key: string) {
  return queryOptions({
    queryKey: ['versions', versionId, 'impact', key] as const,
    queryFn: ({ signal }) =>
      apiRequest<DependencyImpact>(
        `/v1/versions/${versionId}/variables/${encodeURIComponent(key)}/impact`,
        { signal },
      ),
    enabled: versionId.length > 0 && key.length > 0,
  });
}

/** Guarda o crea una variable y revalida la definición. */
export function useUpsertVariable(versionId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (variable: Variable) =>
      apiRequest<Variable>(`/v1/versions/${versionId}/variables`, {
        method: 'PUT',
        body: variable,
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['versions', versionId] });
    },
  });
}

/** Clona una versión para editarla sin tocar la vigente. */
export function useCloneVersion(versionId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload: { label: string; notes?: string }) =>
      apiRequest<Version>(`/v1/versions/${versionId}/clone`, { method: 'POST', body: payload }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['methods'] });
    },
  });
}

/** Valida la definición contra el motor. */
export function useValidateVersion(versionId: string) {
  return useMutation({
    mutationFn: () =>
      apiRequest<ValidationReport>(`/v1/versions/${versionId}/validate`, { method: 'POST' }),
  });
}

/** Ejecuta el método en el laboratorio de pruebas. */
export function useLaboratoryRun() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload: { version_id: string; inputs: Record<string, unknown> }) =>
      apiRequest<Run>('/v1/runs/laboratory', { method: 'POST', body: payload }),
    onSuccess: (run) => {
      void queryClient.invalidateQueries({ queryKey: ['versions', run.version_id, 'runs'] });
    },
  });
}
