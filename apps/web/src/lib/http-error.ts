/** Problema devuelto por la API segun RFC 9457 (application/problem+json). */
export interface ProblemDetails {
  type: string;
  title: string;
  status: number;
  detail?: string;
  instance?: string;
  correlation_id?: string;
  errors?: Array<{ field: string; message: string }>;
}

export class ApiError extends Error {
  readonly status: number;
  readonly problem: ProblemDetails | undefined;
  readonly correlationId: string | undefined;

  constructor(status: number, message: string, problem?: ProblemDetails) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.problem = problem;
    this.correlationId = problem?.correlation_id;
  }

  /** Indica si reintentar la operacion puede tener sentido (uso en cola offline). */
  get isRetriable(): boolean {
    return this.status === 408 || this.status === 429 || this.status >= 500;
  }
}
