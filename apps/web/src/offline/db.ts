import { openDB, type DBSchema, type IDBPDatabase } from 'idb';

/**
 * Almacenamiento local para captura en campo.
 *
 * Reglas (ver docs/architecture/OFFLINE_SYNC.md):
 * - NUNCA se almacenan credenciales, tokens de sesion ni datos personales
 *   innecesarios. Solo mediciones, borradores y operaciones pendientes.
 * - Cada operacion pendiente lleva un `operation_id` (UUID) que el servidor usa
 *   como clave de idempotencia.
 * - Los conflictos no se resuelven sobrescribiendo: se marcan y requieren
 *   decision explicita del usuario.
 */

export const DB_NAME = 'metrocal-offline';
export const DB_VERSION = 1;

export type OutboxStatus = 'pending' | 'in_flight' | 'failed' | 'conflict';

export interface OutboxOperation {
  /** UUID v4. Clave de idempotencia enviada al servidor. */
  operationId: string;
  /** Recurso destino relativo a la API, por ejemplo `/v1/sessions/{id}/measurements`. */
  resourcePath: string;
  method: 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  payload: unknown;
  /** Version del registro remoto conocida al crear la operacion (control optimista). */
  baseVersion: number | null;
  status: OutboxStatus;
  attempts: number;
  /** Epoch ms. Proximo intento permitido (retroceso exponencial). */
  nextAttemptAt: number;
  createdAt: number;
  updatedAt: number;
  lastError: string | null;
}

export interface DraftRecord {
  draftId: string;
  sessionId: string;
  /** Contenido del formulario en curso. Se valida contra el esquema del metodo al sincronizar. */
  values: Record<string, unknown>;
  updatedAt: number;
}

interface MetrocalDB extends DBSchema {
  outbox: {
    key: string;
    value: OutboxOperation;
    indexes: { 'by-status': OutboxStatus; 'by-next-attempt': number };
  };
  drafts: {
    key: string;
    value: DraftRecord;
    indexes: { 'by-session': string };
  };
}

let dbPromise: Promise<IDBPDatabase<MetrocalDB>> | null = null;

export function getDb(): Promise<IDBPDatabase<MetrocalDB>> {
  dbPromise ??= openDB<MetrocalDB>(DB_NAME, DB_VERSION, {
    upgrade(db) {
      if (!db.objectStoreNames.contains('outbox')) {
        const outbox = db.createObjectStore('outbox', { keyPath: 'operationId' });
        outbox.createIndex('by-status', 'status');
        outbox.createIndex('by-next-attempt', 'nextAttemptAt');
      }
      if (!db.objectStoreNames.contains('drafts')) {
        const drafts = db.createObjectStore('drafts', { keyPath: 'draftId' });
        drafts.createIndex('by-session', 'sessionId');
      }
    },
  });
  return dbPromise;
}

/** Elimina todo el estado local. Se invoca al cerrar sesion. */
export async function purgeLocalData(): Promise<void> {
  const db = await getDb();
  await Promise.all([db.clear('outbox'), db.clear('drafts')]);
}

/** Util para pruebas: fuerza la reapertura de la base. */
export function resetDbHandleForTests(): void {
  dbPromise = null;
}
