import { queryOptions, useMutation, useQueryClient } from '@tanstack/react-query';
import { apiRequest } from '@/lib/api-client';
import type { EngineValue, Run, Session } from '@/features/methods/api/types';

/** Una sesión de captura concreta. */
export function sessionQuery(sessionId: string) {
  return queryOptions({
    queryKey: ['sessions', sessionId] as const,
    queryFn: ({ signal }) => apiRequest<Session>(`/v1/sessions/${sessionId}`, { signal }),
    enabled: sessionId.length > 0,
  });
}

/** Sesiones más recientes. */
export const sessionListQuery = queryOptions({
  queryKey: ['sessions'] as const,
  queryFn: ({ signal }) => apiRequest<{ items: Session[] }>('/v1/sessions', { signal }),
});

/** Guarda las mediciones capturadas como borrador. */
export function useSaveInputs(sessionId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (inputs: Record<string, EngineValue>) =>
      apiRequest<Session>(`/v1/sessions/${sessionId}/inputs`, {
        method: 'PUT',
        body: { inputs },
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['sessions', sessionId] });
    },
  });
}

/** Envía la sesión al motor de cálculo. */
export function useExecuteSession(sessionId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => apiRequest<Run>(`/v1/sessions/${sessionId}/execute`, { method: 'POST' }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['sessions', sessionId] });
    },
  });
}
