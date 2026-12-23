import { queryOptions, useMutation, useQueryClient } from '@tanstack/react-query';
import { apiRequest } from '@/lib/api-client';
import { ApiError } from '@/lib/http-error';

/** Cuenta autenticada, tal como la devuelve la API. */
export interface SessionUser {
  id: string;
  email: string;
  display_name: string;
  role: 'admin' | 'metrologo' | 'tecnico' | 'auditor';
}

/**
 * Identidad actual. Un 401 no es un error de red: significa "sin sesión" y
 * se representa como `null` para que la interfaz muestre el inicio de sesión.
 */
export const sessionQuery = queryOptions({
  queryKey: ['auth', 'me'] as const,
  queryFn: async ({ signal }) => {
    try {
      return await apiRequest<SessionUser>('/v1/auth/me', { signal });
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) return null;
      throw error;
    }
  },
  staleTime: 60_000,
  retry: false,
});

/** Inicio de sesión: la cookie HttpOnly la gestiona el navegador. */
export function useLogin() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (credentials: { email: string; password: string }) =>
      apiRequest<SessionUser>('/v1/auth/login', { method: 'POST', body: credentials }),
    onSuccess: (user) => {
      queryClient.setQueryData(sessionQuery.queryKey, user);
      // La sesión cambia lo que se puede ver: se refresca todo.
      void queryClient.invalidateQueries();
    },
  });
}

/** Cierre de sesión. */
export function useLogout() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => apiRequest<void>('/v1/auth/logout', { method: 'POST' }),
    onSuccess: () => {
      queryClient.setQueryData(sessionQuery.queryKey, null);
      queryClient.clear();
    },
  });
}
