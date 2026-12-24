import { beforeEach, describe, expect, it } from 'vitest';
import { backoffDelayMs, countByStatus, dueOperations, enqueue, enqueueLatest, getOperation, markStatus, recoverStaleInFlight } from './outbox';
import { getDb, purgeLocalData, resetDbHandleForTests } from './db';

const base = {
  resourcePath: '/v1/sessions/s-1/measurements',
  method: 'POST' as const,
  payload: { value: 10.0001 },
};

describe('offline operation queue', () => {
  beforeEach(async () => {
    resetDbHandleForTests();
    await getDb();
    await purgeLocalData();
  });

  it('enqueues an operation in pending state', async () => {
    const op = await enqueue({ ...base, operationId: 'op-1', now: 1_000 });
    expect(op.status).toBe('pending');
    expect(op.attempts).toBe(0);
    expect(await countByStatus()).toMatchObject({ pending: 1, conflict: 0 });
  });

  it('is idempotent: the same operationId is not duplicated', async () => {
    await enqueue({ ...base, operationId: 'op-1', now: 1_000 });
    await enqueue({ ...base, operationId: 'op-1', payload: { value: 99 }, now: 2_000 });
    const counts = await countByStatus();
    expect(counts.pending).toBe(1);
    const db = await getDb();
    // El payload original se conserva: reencolar no sobrescribe la medicion.
    expect(await db.get('outbox', 'op-1')).toMatchObject({ payload: { value: 10.0001 } });
  });

  it('honors exponential backoff after a failure', async () => {
    await enqueue({ ...base, operationId: 'op-1', now: 0 });
    await markStatus('op-1', 'failed', 'HTTP 503', 0);
    expect(await dueOperations(0)).toHaveLength(0);
    expect(await dueOperations(backoffDelayMs(1))).toHaveLength(1);
  });

  it('does not automatically retry a conflicted operation', async () => {
    await enqueue({ ...base, operationId: 'op-1', now: 0 });
    await markStatus('op-1', 'conflict', 'version mismatch', 0);
    expect(await dueOperations(Number.MAX_SAFE_INTEGER)).toHaveLength(0);
    expect((await countByStatus()).conflict).toBe(1);
  });

  it('returns due operations in FIFO order', async () => {
    await enqueue({ ...base, operationId: 'op-2', now: 200 });
    await enqueue({ ...base, operationId: 'op-1', now: 100 });
    const due = await dueOperations(1_000);
    expect(due.map((o) => o.operationId)).toEqual(['op-1', 'op-2']);
  });

  it('caps the backoff at 10 minutes', () => {
    expect(backoffDelayMs(1)).toBe(5_000);
    expect(backoffDelayMs(3)).toBe(20_000);
    expect(backoffDelayMs(20)).toBe(600_000);
  });

  // «Gana la última»: la carga se actualiza SIEMPRE, incluso con la
  // operación en vuelo; quien drena detecta la escritura por `updatedAt` y
  // reencola en lugar de eliminar. Sin esto, un guardado rápido entre el
  // envío y su confirmación se perdería en silencio.
  it('enqueueLatest nunca pierde la última carga, ni en vuelo', async () => {
    await enqueueLatest({ ...base, operationId: 'op-lw', payload: { v: 1 }, now: 1_000 });
    await enqueueLatest({ ...base, operationId: 'op-lw', payload: { v: 2 }, now: 2_000 });
    let held = await getOperation('op-lw');
    expect(held?.payload).toEqual({ v: 2 });
    expect(held?.status).toBe('pending');

    // Simula el vuelo: el drenador lo marca y ALGUIEN escribe mientras tanto.
    await markStatus('op-lw', 'in_flight', null, 3_000);
    await enqueueLatest({ ...base, operationId: 'op-lw', payload: { v: 3 }, now: 4_000 });
    held = await getOperation('op-lw');
    expect(held?.payload).toEqual({ v: 3 });
    expect(held?.status).toBe('in_flight');
    // El drenador compara updatedAt (4000 > inicio del vuelo) → reencola.
    expect(held && held.updatedAt > 3_000).toBe(true);
  });


  // Una navegación puede matar el JS a mitad del envío: el vuelo huérfano
  // debe volver a pending pasado el umbral, jamás quedarse atascado.
  it('recupera los vuelos huérfanos', async () => {
    await enqueue({ ...base, operationId: 'op-stale', now: 1_000 });
    await markStatus('op-stale', 'in_flight', null, 1_000);
    expect(await recoverStaleInFlight(60_000, 30_000)).toBe(0);
    expect((await getOperation('op-stale'))?.status).toBe('in_flight');
    expect(await recoverStaleInFlight(60_000, 62_000)).toBe(1);
    const held = await getOperation('op-stale');
    expect(held?.status).toBe('pending');
    expect(held?.nextAttemptAt).toBe(62_000);
  });
});
