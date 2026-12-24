import { env } from './env';
import { ApiError, type ProblemDetails } from './http-error';

/**
 * Cliente HTTP unico contra la API publica de Go.
 *
 * Decisiones de seguridad:
 * - `credentials: 'include'`: la sesion viaja en una cookie HttpOnly emitida por
 *   el backend. El frontend nunca lee ni almacena el token de sesion.
 * - No se usa localStorage ni sessionStorage para credenciales.
 * - Toda mutacion acepta una clave de idempotencia para la cola offline.
 */

export interface RequestOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  body?: unknown;
  signal?: AbortSignal;
  /** Clave de idempotencia (UUID) para reintentos seguros de mutaciones. */
  idempotencyKey?: string;
  /** Completa la petición aunque la página navegue (límite 64 KB de cuerpo). */
  keepalive?: boolean;
  /** Milisegundos antes de abortar. 0 desactiva el limite. */
  timeoutMs?: number;
}

const DEFAULT_TIMEOUT_MS = 20_000;

function joinUrl(base: string, path: string): string {
  return `${base.replace(/\/+$/, '')}/${path.replace(/^\/+/, '')}`;
}

export async function apiRequest<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const { method = 'GET', body, idempotencyKey, keepalive, timeoutMs = DEFAULT_TIMEOUT_MS } = options;

  const controller = new AbortController();
  const timer =
    timeoutMs > 0 ? setTimeout(() => controller.abort(new Error('timeout')), timeoutMs) : undefined;
  if (options.signal) {
    options.signal.addEventListener('abort', () => controller.abort(options.signal?.reason), {
      once: true,
    });
  }

  const headers = new Headers({ Accept: 'application/json' });
  if (body !== undefined) headers.set('Content-Type', 'application/json');
  if (idempotencyKey) headers.set('Idempotency-Key', idempotencyKey);

  let response: Response;
  try {
    response = await fetch(joinUrl(env.VITE_API_BASE_URL, path), {
      method,
      ...(keepalive ? { keepalive: true } : {}),
      headers,
      credentials: 'include',
      signal: controller.signal,
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
  } catch (cause) {
    throw new ApiError(0, 'No fue posible contactar al servidor.', {
      type: 'about:blank',
      title: 'network_error',
      status: 0,
      detail: cause instanceof Error ? cause.message : String(cause),
    });
  } finally {
    if (timer) clearTimeout(timer);
  }

  if (response.status === 204) return undefined as T;

  const contentType = response.headers.get('content-type') ?? '';
  const payload: unknown = contentType.includes('json') ? await response.json() : undefined;

  if (!response.ok) {
    const problem = payload as ProblemDetails | undefined;
    throw new ApiError(response.status, problem?.title ?? response.statusText, problem);
  }

  return payload as T;
}
