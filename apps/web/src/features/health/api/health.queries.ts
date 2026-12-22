import { queryOptions } from '@tanstack/react-query';
import { z } from 'zod';
import { apiRequest } from '@/lib/api-client';

export const componentCheckSchema = z.object({
  status: z.enum(['ok', 'degraded', 'down']),
  detail: z.string().optional(),
  latency_ms: z.number().nonnegative().optional(),
});

export const readinessSchema = z.object({
  status: z.enum(['ok', 'degraded', 'down']),
  service: z.string(),
  version: z.string(),
  checks: z.record(z.string(), componentCheckSchema),
});

export type Readiness = z.infer<typeof readinessSchema>;

async function fetchReadiness(signal: AbortSignal): Promise<Readiness> {
  const raw = await apiRequest<unknown>('/readyz', { signal, timeoutMs: 8_000 });
  return readinessSchema.parse(raw);
}

export const readinessQuery = queryOptions({
  queryKey: ['system', 'readiness'] as const,
  queryFn: ({ signal }) => fetchReadiness(signal),
  staleTime: 10_000,
  refetchInterval: 30_000,
});
