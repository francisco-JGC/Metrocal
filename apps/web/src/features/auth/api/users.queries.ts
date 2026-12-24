import { queryOptions, useMutation, useQueryClient } from '@tanstack/react-query';
import { apiRequest } from '@/lib/api-client';

/** Cuenta de la plataforma (la contraseña jamás viaja). */
export interface UserAccount {
  id: string;
  email: string;
  display_name: string;
  role: 'admin' | 'metrologo' | 'tecnico' | 'auditor';
  active: boolean;
  created_at: string;
}

export const usersQuery = queryOptions({
  queryKey: ['users'] as const,
  queryFn: ({ signal }) => apiRequest<{ items: UserAccount[] }>('/v1/auth/users', { signal }),
});

export function useCreateUser() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: { email: string; password: string; display_name: string; role: string }) =>
      apiRequest<UserAccount>('/v1/auth/users', { method: 'POST', body }),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ['users'] }),
  });
}

export function useSetUserStatus() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, active }: { id: string; active: boolean }) =>
      apiRequest<UserAccount>(`/v1/auth/users/${id}/status`, {
        method: 'PATCH',
        body: { active },
      }),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ['users'] }),
  });
}

export function useSetUserRole() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, role }: { id: string; role: string }) =>
      apiRequest<UserAccount>(`/v1/auth/users/${id}/role`, { method: 'PATCH', body: { role } }),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ['users'] }),
  });
}

export function useResetUserPassword() {
  return useMutation({
    mutationFn: ({ id, password }: { id: string; password: string }) =>
      apiRequest<UserAccount>(`/v1/auth/users/${id}/password`, {
        method: 'POST',
        body: { password },
      }),
  });
}

export function useChangeMyPassword() {
  return useMutation({
    mutationFn: (body: { current: string; next: string }) =>
      apiRequest<UserAccount>('/v1/auth/password', { method: 'POST', body }),
  });
}
