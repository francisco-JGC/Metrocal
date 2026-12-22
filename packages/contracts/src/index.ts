/**
 * Contratos compartidos entre el frontend, la API de Go y el motor de Rust.
 *
 * Estos tipos son el reflejo en TypeScript de los JSON Schema de `schemas/`.
 * Si cambia un esquema, debe cambiar este archivo en el mismo commit; la
 * validacion de `scripts/validate-schemas.mjs` cubre los esquemas y los
 * ejemplos, no el tipado.
 */

/** Valor etiquetado del motor. */
export type EngineValue =
  | { kind: 'number'; value: number }
  | { kind: 'text'; value: string }
  | { kind: 'boolean'; value: boolean }
  | { kind: 'array'; value: EngineValue[] }
  | { kind: 'missing' }
  | { kind: 'not_applicable' };

/** Modo de redondeo declarado por una politica. */
export type RoundingMode = 'none' | 'half_away_from_zero' | 'half_to_even' | 'toward_zero';

/** Precision de publicacion. */
export type OutputPrecision =
  { type: 'decimal_places'; places: number } | { type: 'significant_digits'; digits: number };

/** Politica numerica versionada. */
export interface NumericPolicy {
  id: string;
  arithmetic?: 'binary64';
  intermediate_rounding?: RoundingMode;
  output_rounding?: RoundingMode;
  output_precision?: OutputPrecision | null;
}

/** Papel de una variable dentro del metodo. */
export type VariableRole = 'input' | 'constant' | 'intermediate' | 'result';

/** Tipo declarado de una variable. */
export type VariableDataType = 'number' | 'text' | 'boolean' | 'number_array';

/** Evidencia documental de procedencia. Nunca se usa para resolver formulas. */
export interface Provenance {
  sheet: string;
  cell: string;
  note?: string | null;
}

/** Declaracion de una variable. */
export interface VariableDefinition {
  name: string;
  role: VariableRole;
  data_type: VariableDataType;
  unit?: string | null;
  formula?: string | null;
  constant_value?: EngineValue | null;
  required?: boolean;
  policy?: NumericPolicy | null;
  provenance?: Provenance | null;
  description?: string | null;
}

/** Definicion versionada de un metodo de calibracion. */
export interface MethodDefinition {
  method_code: string;
  version_id: string;
  policy?: NumericPolicy;
  variables: VariableDefinition[];
}

/** Versiones que participaron en una ejecucion. */
export interface EngineVersions {
  engine: string;
  core: string;
  functions: string;
}

/** Advertencia emitida durante la ejecucion. */
export interface EngineWarning {
  code: string;
  context: string;
  message: string;
}

/** Entrada de la traza de calculo. */
export interface TraceEntry {
  sequence: number;
  operation_id: string;
  variable: string;
  role: VariableRole;
  expression?: string | null;
  substituted?: string | null;
  inputs: Array<{ variable: string; value: EngineValue }>;
  raw_value: EngineValue;
  formatted_value: EngineValue;
  unit?: string | null;
  policy_id: string;
}

/** Documento de traza completo. */
export interface CalculationTrace {
  method_code: string;
  method_version_id: string;
  engine_version: string;
  functions_version: string;
  entries: TraceEntry[];
  warnings: EngineWarning[];
}

/** Solicitud de ejecucion. */
export interface EvaluateRequest {
  method: MethodDefinition;
  inputs: Record<string, EngineValue>;
  correlation_id?: string | null;
}

/** Respuesta de ejecucion. */
export interface EvaluateResponse {
  results: Record<string, EngineValue>;
  intermediate_values: Record<string, EngineValue>;
  warnings: EngineWarning[];
  trace: CalculationTrace;
  evaluated_nodes: number;
  versions: EngineVersions;
}

/** Error normalizado segun RFC 9457. */
export interface ProblemDetails {
  type: string;
  title: string;
  status: number;
  detail?: string;
  instance?: string;
  correlation_id?: string;
  errors?: Array<{ field: string; message: string }>;
}

/** Estado de un componente en las sondas de salud. */
export type ComponentStatus = 'ok' | 'degraded' | 'down';

/** Informe de disponibilidad de la API. */
export interface ReadinessReport {
  status: ComponentStatus;
  service: string;
  version: string;
  checks: Record<string, { status: ComponentStatus; detail?: string; latency_ms?: number }>;
}

/** Identificadores de los esquemas publicados. */
export const SCHEMA_IDS = {
  value: 'https://metrocal.local/schemas/value.schema.json',
  numericPolicy: 'https://metrocal.local/schemas/numeric-policy.schema.json',
  methodDefinition: 'https://metrocal.local/schemas/method-definition.schema.json',
  evaluateRequest: 'https://metrocal.local/schemas/evaluate-request.schema.json',
  evaluateResponse: 'https://metrocal.local/schemas/evaluate-response.schema.json',
  problemDetails: 'https://metrocal.local/schemas/problem-details.schema.json',
} as const;
