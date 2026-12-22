import { QueryClient } from '@tanstack/react-query';
import { ApiError } from '@/lib/http-error';

/**
 * Estado remoto centralizado. No se duplica en stores locales: TanStack Query
 * es la unica fuente del estado del servidor en el cliente.
 */
export function createQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 30_000,
        gcTime: 5 * 60_000,
        refetchOnWindowFocus: false,
        retry: (failureCount, error) => {
          if (error instanceof ApiError && !error.isRetriable) return false;
          return failureCount < 2;
        },
      },
      mutations: {
        // Las mutaciones NO se reintentan automaticamente: la cola offline
        // controla los reintentos con claves de idempotencia explicitas.
        retry: false,
      },
    },
  });
}
