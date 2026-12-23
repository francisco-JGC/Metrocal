/**
 * Tipos de la configuración de métodos.
 *
 * Reflejan el contrato de la API de Go. No duplican lógica: el motor es la
 * única autoridad sobre qué es una definición válida.
 */

/** Estado del ciclo de vida de una versión. */
export type VersionStatus =
  'draft' | 'in_validation' | 'in_review' | 'approved' | 'current' | 'retired';

/** Papel de una variable dentro del método. */
export type VariableRole = 'input' | 'constant' | 'intermediate' | 'result';

/** Tipo declarado de una variable. */
export type VariableDataType = 'number' | 'text' | 'boolean' | 'number_array';

/** Valor etiquetado tal como lo entiende el motor. */
export type EngineValue =
  | { kind: 'number'; value: number }
  | { kind: 'text'; value: string }
  | { kind: 'boolean'; value: boolean }
  | { kind: 'array'; value: EngineValue[] }
  | { kind: 'missing' }
  | { kind: 'not_applicable' };

/** Procedencia documental de una variable. Evidencia, nunca ejecución. */
export interface Provenance {
  sheet?: string;
  cell?: string;
  note?: string;
}

/** Método de calibración. */
export interface Method {
  id: string;
  code: string;
  name: string;
  description: string;
  created_at: string;
  updated_at: string;
}

/** Versión de un método. */
export interface Version {
  id: string;
  method_id: string;
  label: string;
  status: VersionStatus;
  numeric_policy: Record<string, unknown>;
  notes: string;
  row_version: number;
  approved_by?: string;
  approved_at?: string;
  created_at: string;
  updated_at: string;
}

/** Variable declarada en una versión. */
export interface Variable {
  key: string;
  technical_id?: string;
  role: VariableRole;
  data_type: VariableDataType;
  unit?: string;
  formula?: string;
  constant_value?: unknown;
  required: boolean;
  pending_approval: boolean;
  description?: string;
  provenance?: Provenance;
  display_order: number;
  /** Bloque al que pertenece; vacío o ausente para un escalar. */
  block_name?: string;
}

/** Bloque repetible: una colección de filas con las mismas columnas. */
export interface Block {
  name: string;
  min_rows: number;
  max_rows?: number;
  description?: string;
  display_order: number;
}

/** Campo de captura vinculado a una variable. */
export interface FormField {
  id: string;
  section_id: string;
  variable_key: string;
  label: string;
  help_text?: string;
  control: 'number' | 'text' | 'select' | 'date' | 'checkbox' | 'computed';
  unit?: string;
  required: boolean;
  display_order: number;
  config: Record<string, unknown>;
}

/** Sección del formulario de captura. */
export interface FormSection {
  id: string;
  key: string;
  title: string;
  description?: string;
  repeatable: boolean;
  min_rows: number;
  max_rows: number;
  display_order: number;
  fields: FormField[];
}

/** Tabla de referencia versionada. */
export interface ReferenceTable {
  name: string;
  table_version: string;
  columns: Array<Record<string, unknown>>;
  rows: unknown[][];
  provenance?: string;
}

/** Dependencia externa declarada por una plantilla de subproceso. */
export interface TemplateInput {
  key: string;
  block_name?: string;
  data_type: VariableDataType;
  unit?: string;
  description?: string;
}

/** Plantilla de subproceso extraída de una versión (ADR 0014). */
export interface SubprocessTemplate {
  id: string;
  name: string;
  title: string;
  description?: string;
  origin_version_id: string;
  origin_method_code: string;
  origin_label: string;
  inputs: TemplateInput[];
  variables: Variable[];
  blocks: Block[];
  reference_tables: ReferenceTable[];
  created_at: string;
}

/** Resumen de lo insertado al aplicar una plantilla. */
export interface ApplyTemplateResult {
  created_variables: number;
  created_blocks: number;
  created_tables: number;
  created_inputs: number;
  pending_inputs: TemplateInput[];
}

/** Definición completa de una versión. */
export interface Definition {
  method: Method;
  version: Version;
  variables: Variable[];
  blocks: Block[];
  reference_tables: ReferenceTable[];
  sections: FormSection[];
  certificate_profiles: CertificateProfile[];
}

/** Campo de un bloque de certificado: vínculo con una variable del motor. */
export interface CertificateField {
  label: string;
  variable: string;
  decimals?: number;
  unit?: string;
}

/** Bloque de presentación de un perfil de certificado. */
export interface CertificateBlock {
  type: 'header' | 'text' | 'variables' | 'lab_info' | 'instrument' | 'results_table' | 'points_table' | 'note' | 'footer';
  title?: string;
  text?: string;
  fields?: CertificateField[];
  visible_if_variable?: string;
  visible_if_equals?: string;
}

/** Perfil de certificado persistido y versionado. */
export interface CertificateProfile {
  id?: string;
  version_id?: string;
  name: string;
  title?: string;
  blocks: CertificateBlock[];
}

/** Borrador de certificado persistido (siempre `official: false`). */
export interface CertificateDraft {
  id: string;
  run_id: string;
  profile: string;
  official: boolean;
  pdf_sha256: string;
  pdf_bytes: number;
  created_at: string;
}

/** Resultado de probar una fórmula con datos de ejemplo. */
export interface FormulaPreview {
  status: string;
  value?: EngineValue;
  warnings?: Array<Record<string, unknown>>;
  error_detail?: Record<string, unknown>;
}

/** Informe de validación devuelto por el motor. */
export interface ValidationReport {
  valid: boolean;
  errors: Array<Record<string, unknown>>;
  execution_order: string[];
  required_inputs: string[];
  versions: Record<string, string>;
}

/** Función autorizada del motor. */
export interface EngineFunction {
  name: string;
  min_args: number;
  max_args?: number;
  description: string;
}

/** Entrada de la traza de cálculo. */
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

/** Traza completa de una ejecución. */
export interface CalculationTrace {
  method_code: string;
  method_version_id: string;
  engine_version: string;
  functions_version: string;
  entries: TraceEntry[];
  warnings: Array<{ code: string; context: string; message: string }>;
}

/** Sesión de captura. */
export interface Session {
  id: string;
  version_id: string;
  reference: string;
  instrument_code: string;
  technician: string;
  client_name?: string;
  client_address?: string;
  certificate_number?: string;
  details?: Record<string, string>;
  status: string;
  reviewed_by?: string;
  reviewed_at?: string;
  inputs: Record<string, EngineValue>;
  created_at: string;
  updated_at: string;
}

/** Ejecución de cálculo persistida. Es inmutable. */
export interface Run {
  id: string;
  session_id?: string;
  version_id: string;
  kind: 'calibration' | 'laboratory';
  status: 'ok' | 'definition_error' | 'calculation_error';
  engine_version: string;
  core_version: string;
  functions_version: string;
  inputs: Record<string, EngineValue>;
  results: Record<string, EngineValue>;
  intermediate: Record<string, EngineValue>;
  warnings: Array<{ code: string; context: string; message: string }>;
  provisional: string[] | null;
  trace: CalculationTrace;
  error_detail?: Record<string, unknown>;
  duration_ms: number;
  created_at: string;
}

/** Diferencia de una variable entre dos ejecuciones. */
export interface Difference {
  variable: string;
  before: unknown;
  after: unknown;
  absolute_difference?: number;
  relative_difference?: number;
  comparable: boolean;
}

/** Impacto de modificar una variable. */
export interface DependencyImpact {
  variable: string;
  used_by: string[];
  depends_on: string[];
}

/** Texto legible de un valor del motor, sin inventar ceros. */
export function describeValue(value: EngineValue | undefined): string {
  if (!value) return '—';
  switch (value.kind) {
    case 'number':
      return String(value.value);
    case 'text':
      return value.value;
    case 'boolean':
      return value.value ? 'verdadero' : 'falso';
    case 'array':
      return `[${value.value.map(describeValue).join(', ')}]`;
    case 'missing':
      return 'ausente';
    case 'not_applicable':
      return 'no aplicable';
  }
}
