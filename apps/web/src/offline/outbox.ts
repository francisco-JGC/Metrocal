import { getDb, type OutboxOperation, type OutboxStatus } from './db';

/** Retroceso exponencial acotado: 5s, 10s, 20s, ... maximo 10 min. */
export function backoffDelayMs(attempts: number): number {
  const base = 5_000 * 2 ** Math.max(0, attempts - 1);
  return Math.min(base, 600_000);
}

export interface EnqueueInput {
  operationId: string;
  resourcePath: string;
  method: OutboxOperation['method'];
  payload: unknown;
  baseVersion?: number | null;
  now?: number;
}

/**
 * Registra una operacion pendiente. Es idempotente respecto al `operationId`:
 * encolar dos veces la misma operacion no duplica el envio.
 */
export async function enqueue(input: EnqueueInput): Promise<OutboxOperation> {
  const db = await getDb();
  const existing = await db.get('outbox', input.operationId);
  if (existing) return existing;

  const now = input.now ?? Date.now();
  const operation: OutboxOperation = {
    operationId: input.operationId,
    resourcePath: input.resourcePath,
    method: input.method,
    payload: input.payload,
    baseVersion: input.baseVersion ?? null,
    status: 'pending',
    attempts: 0,
    nextAttemptAt: now,
    createdAt: now,
    updatedAt: now,
    lastError: null,
  };
  await db.put('outbox', operation);
  return operation;
}

/** Operaciones listas para intentar sincronizacion, en orden de creacion (FIFO). */
export async function dueOperations(now: number = Date.now()): Promise<OutboxOperation[]> {
  const db = await getDb();
  const all = await db.getAll('outbox');
  return all
    .filter((op) => (op.status === 'pending' || op.status === 'failed') && op.nextAttemptAt <= now)
    .toSorted((a, b) => a.createdAt - b.createdAt);
}

export async function markStatus(
  operationId: string,
  status: OutboxStatus,
  error: string | null = null,
  now: number = Date.now(),
): Promise<void> {
  const db = await getDb();
  const op = await db.get('outbox', operationId);
  if (!op) return;
  const attempts = status === 'failed' || status === 'conflict' ? op.attempts + 1 : op.attempts;
  await db.put('outbox', {
    ...op,
    status,
    attempts,
    lastError: error,
    updatedAt: now,
    // Un conflicto NO se reintenta solo: exige decision del usuario.
    nextAttemptAt: status === 'failed' ? now + backoffDelayMs(attempts) : op.nextAttemptAt,
  });
}

export async function remove(operationId: string): Promise<void> {
  const db = await getDb();
  await db.delete('outbox', operationId);
}

export async function countByStatus(): Promise<Record<OutboxStatus, number>> {
  const db = await getDb();
  const all = await db.getAll('outbox');
  const counts: Record<OutboxStatus, number> = {
    pending: 0,
    in_flight: 0,
    failed: 0,
    conflict: 0,
  };
  for (const op of all) counts[op.status] += 1;
  return counts;
}
