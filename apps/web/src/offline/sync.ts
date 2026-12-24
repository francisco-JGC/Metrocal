import { apiRequest } from '@/lib/api-client';
import { dueOperations, getOperation, markStatus, recoverStaleInFlight, remove } from './outbox';

/**
 * Drena la cola de operaciones pendientes contra la API.
 *
 * Reglas (docs/architecture/OFFLINE_SYNC.md): cada operación viaja con su
 * clave de idempotencia; un fallo transitorio reintenta con retroceso; un 409
 * queda marcado como conflicto y exige decisión del usuario, jamás se pisa.
 */
export async function drainOutbox(): Promise<{ sent: number; failed: number }> {
  if (!navigator.onLine) return { sent: 0, failed: 0 };
  await recoverStaleInFlight();
  let sent = 0;
  let failed = 0;
  for (const operation of await dueOperations()) {
    const flightStartedAt = operation.updatedAt;
    await markStatus(operation.operationId, 'in_flight');
    try {
      await apiRequest(operation.resourcePath, {
        method: operation.method,
        body: operation.payload,
        idempotencyKey: operation.operationId,
        // El guardado sobrevive a la navegación (los cuerpos son de ~3 KB,
        // muy por debajo del límite de 64 KB de keepalive).
        keepalive: true,
      });
      // Si alguien actualizo la carga durante el vuelo, se reencola la nueva
      // version en lugar de eliminarla: la ultima escritura siempre llega.
      const current = await getOperation(operation.operationId);
      if (current && current.updatedAt > flightStartedAt) {
        await markStatus(operation.operationId, 'pending');
      } else {
        await remove(operation.operationId);
      }
      sent += 1;
    } catch (error) {
      const message = String(error);
      const conflict = message.includes('409') || message.includes('conflicto');
      await markStatus(operation.operationId, conflict ? 'conflict' : 'failed', message);
      failed += 1;
    }
  }
  return { sent, failed };
}

let timer: ReturnType<typeof setInterval> | null = null;

/** Arranca el drenaje periódico (una sola vez por pestaña). */
export function startOutboxSync(intervalMs = 5_000): void {
  if (timer) return;
  timer = setInterval(() => void drainOutbox(), intervalMs);
  window.addEventListener('online', () => void drainOutbox());
}
