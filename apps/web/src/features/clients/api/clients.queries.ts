import { queryOptions, useMutation, useQueryClient } from '@tanstack/react-query';
import { apiRequest } from '@/lib/api-client';

/** Cliente del laboratorio: el solicitante de los servicios. */
export interface Client {
  id: string;
  company_name: string;
  contact_name: string;
  email: string;
  phone: string;
  address: string;
  active: boolean;
  created_at: string;
  updated_at: string;
}

/** Datos de contacto editables de un cliente. */
export interface ClientBody {
  company_name: string;
  contact_name: string;
  email: string;
  phone: string;
  address: string;
}

export const clientsQuery = queryOptions({
  queryKey: ['clients'] as const,
  queryFn: ({ signal }) => apiRequest<{ items: Client[] }>('/v1/clients', { signal }),
  staleTime: 30_000,
});

export function useCreateClient() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: ClientBody) => apiRequest<Client>('/v1/clients', { method: 'POST', body }),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ['clients'] }),
  });
}

export function useUpdateClient() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...body }: ClientBody & { id: string }) =>
      apiRequest<Client>(`/v1/clients/${id}`, { method: 'PUT', body }),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ['clients'] }),
  });
}

export function useSetClientStatus() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, active }: { id: string; active: boolean }) =>
      apiRequest<Client>(`/v1/clients/${id}/status`, { method: 'PATCH', body: { active } }),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ['clients'] }),
  });
}
