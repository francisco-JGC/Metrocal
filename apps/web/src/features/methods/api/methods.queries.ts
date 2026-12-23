import { queryOptions, useMutation, useQueryClient } from '@tanstack/react-query';
import { apiRequest } from '@/lib/api-client';
import type {
  ApplyTemplateResult,
  Block,
  CertificateDraft,
  CertificateProfile,
  Definition,
  DependencyImpact,
  EngineFunction,
  FormulaPreview,
  Method,
  ReferenceTable,
  Run,
  Session,
  SubprocessTemplate,
  ValidationReport,
  Variable,
  Version,
} from './types';

interface Collection<T> {
  items: T[];
}

/** Catálogo de métodos. */
export const methodsQuery = queryOptions({
  queryKey: ['methods'] as const,
  queryFn: ({ signal }) => apiRequest<Collection<Method>>('/v1/methods', { signal }),
  staleTime: 30_000,
});

/** Versiones de un método. */
export function versionsQuery(code: string) {
  return queryOptions({
    queryKey: ['methods', code, 'versions'] as const,
    queryFn: ({ signal }) =>
      apiRequest<Collection<Version>>(`/v1/methods/${encodeURIComponent(code)}/versions`, {
        signal,
      }),
    enabled: code.length > 0,
  });
}

/** Definición completa de una versión. */
export function definitionQuery(versionId: string) {
  return queryOptions({
    queryKey: ['versions', versionId] as const,
    queryFn: ({ signal }) => apiRequest<Definition>(`/v1/versions/${versionId}`, { signal }),
    enabled: versionId.length > 0,
  });
}

/** Catálogo de funciones autorizadas del motor. */
export const functionCatalogQuery = queryOptions({
  queryKey: ['engine', 'functions'] as const,
  queryFn: ({ signal }) =>
    apiRequest<Collection<EngineFunction>>('/v1/catalog/functions', { signal }),
  // El catálogo solo cambia al desplegar un motor nuevo.
  staleTime: 10 * 60_000,
});

/** Ejecuciones de una versión. */
export function runsQuery(versionId: string) {
  return queryOptions({
    queryKey: ['versions', versionId, 'runs'] as const,
    queryFn: ({ signal }) =>
      apiRequest<Collection<Run>>(`/v1/versions/${versionId}/runs`, { signal }),
    enabled: versionId.length > 0,
  });
}

/** Una ejecución concreta. */
export function runQuery(runId: string) {
  return queryOptions({
    queryKey: ['runs', runId] as const,
    queryFn: ({ signal }) => apiRequest<Run>(`/v1/runs/${runId}`, { signal }),
    enabled: runId.length > 0,
  });
}

/** Guarda o crea una variable y revalida la definición. */
export function useUpsertVariable(versionId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (variable: Variable) =>
      apiRequest<Variable>(`/v1/versions/${versionId}/variables`, {
        method: 'PUT',
        body: variable,
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['versions', versionId] });
    },
  });
}

/** Crea o actualiza un bloque repetible. */
export function useUpsertBlock(versionId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (block: Partial<Block> & { name: string }) =>
      apiRequest<Block>(`/v1/versions/${versionId}/blocks`, { method: 'PUT', body: block }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['versions', versionId] });
    },
  });
}

/** Elimina un bloque; el backend valida que nada dependa de sus columnas. */
export function useDeleteBlock(versionId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (name: string) =>
      apiRequest<void>(`/v1/versions/${versionId}/blocks/${encodeURIComponent(name)}`, {
        method: 'DELETE',
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['versions', versionId] });
    },
  });
}

/** Sesiones de calibración (las capturas reales, con su estado). */
export const sessionsQuery = queryOptions({
  queryKey: ['sessions'] as const,
  queryFn: ({ signal }) => apiRequest<Collection<Session>>('/v1/sessions', { signal }),
  refetchInterval: 15_000,
});

/** Ejecuciones de una sesión de calibración. */
export function sessionRunsQuery(sessionId: string) {
  return queryOptions({
    queryKey: ['sessions', sessionId, 'runs'] as const,
    queryFn: ({ signal }) =>
      apiRequest<Collection<Run>>(`/v1/sessions/${sessionId}/runs`, { signal }),
    enabled: sessionId.length > 0,
  });
}

/** Revisión del metrólogo: sella la sesión y asigna número de serie. */
export function useReviewSession() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (sessionId: string) =>
      apiRequest<Session>(`/v1/sessions/${sessionId}/review`, { method: 'POST', body: {} }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['sessions'] });
    },
  });
}

/** Reemplaza una tabla de referencia completa (solo versiones editables). */
export function useUpsertReferenceTable(versionId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (table: ReferenceTable) =>
      apiRequest<ReferenceTable>(`/v1/versions/${versionId}/reference-tables`, {
        method: 'PUT',
        body: table,
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['versions', versionId] });
    },
  });
}

/** Biblioteca de plantillas de subproceso de la instalación. */
export const templatesQuery = queryOptions({
  queryKey: ['templates'] as const,
  queryFn: ({ signal }) =>
    apiRequest<Collection<SubprocessTemplate>>('/v1/templates', { signal }),
});

/** Petición de extracción de una plantilla desde una versión. */
export interface ExtractTemplateRequest {
  name: string;
  title: string;
  description: string;
  version_id: string;
  variables: Array<{ block_name: string; key: string }>;
  blocks: string[];
  reference_tables: string[];
}

/** Congela una plantilla desde una versión existente. */
export function useExtractTemplate() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (request: ExtractTemplateRequest) =>
      apiRequest<SubprocessTemplate>('/v1/templates', { method: 'POST', body: request }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['templates'] });
    },
  });
}

/** Inserta una plantilla en una versión borrador. */
export function useApplyTemplate(versionId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (templateId: string) =>
      apiRequest<ApplyTemplateResult>(`/v1/versions/${versionId}/apply-template`, {
        method: 'POST',
        body: { template_id: templateId },
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['versions', versionId] });
    },
  });
}

/** Elimina una variable; el backend valida dependencias. */
export function useDeleteVariable(versionId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (target: { key: string; block?: string }) =>
      apiRequest<void>(
        `/v1/versions/${versionId}/variables/${encodeURIComponent(target.key)}${
          target.block ? `?block=${encodeURIComponent(target.block)}` : ''
        }`,
        { method: 'DELETE' },
      ),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['versions', versionId] });
    },
  });
}

/** Impacto de una variable: quién la usa y de qué depende. */
export function impactQuery(versionId: string, key: string, block: string) {
  return queryOptions({
    queryKey: ['versions', versionId, 'impact', block, key] as const,
    queryFn: ({ signal }) =>
      apiRequest<DependencyImpact>(
        `/v1/versions/${versionId}/variables/${encodeURIComponent(key)}/impact${
          block ? `?block=${encodeURIComponent(block)}` : ''
        }`,
        { signal },
      ),
    enabled: key.length > 0,
  });
}

/** Prueba una fórmula con datos de ejemplo sobre una ejecución base. */
export function usePreviewFormula(versionId: string) {
  return useMutation({
    mutationFn: (payload: { formula: string; base_run_id?: string; inputs?: Record<string, unknown> }) =>
      apiRequest<FormulaPreview>(`/v1/versions/${versionId}/preview`, {
        method: 'POST',
        body: { inputs: {}, ...payload },
      }),
  });
}

/** Perfiles de certificado de una versión. */
export function certificateProfilesQuery(versionId: string) {
  return queryOptions({
    queryKey: ['versions', versionId, 'certificate-profiles'] as const,
    queryFn: ({ signal }) =>
      apiRequest<Collection<CertificateProfile>>(
        `/v1/versions/${versionId}/certificate-profiles`,
        { signal },
      ),
  });
}

/** Guarda un perfil de certificado (configuración versionada). */
export function useUpsertCertificateProfile(versionId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (profile: CertificateProfile) =>
      apiRequest<CertificateProfile>(`/v1/versions/${versionId}/certificate-profiles`, {
        method: 'PUT',
        body: profile,
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: ['versions', versionId, 'certificate-profiles'],
      });
    },
  });
}

/** Borradores de certificado de una ejecución. */
export function certificateDraftsQuery(runId: string) {
  return queryOptions({
    queryKey: ['runs', runId, 'certificate-drafts'] as const,
    queryFn: ({ signal }) =>
      apiRequest<Collection<CertificateDraft>>(`/v1/runs/${runId}/certificate-drafts`, {
        signal,
      }),
    enabled: runId.length > 0,
  });
}

/** Genera el PDF del certificado en el servidor y lo persiste con su hash. */
export function useGenerateCertificatePDF(runId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (profile: string) =>
      apiRequest<CertificateDraft>(`/v1/runs/${runId}/certificate-drafts/generate`, {
        method: 'POST',
        body: { profile },
        timeoutMs: 120_000,
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['runs', runId, 'certificate-drafts'] });
    },
  });
}

/** Clona una versión para editarla sin tocar la vigente. */
export function useCloneVersion(versionId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload: { label: string; notes?: string }) =>
      apiRequest<Version>(`/v1/versions/${versionId}/clone`, { method: 'POST', body: payload }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['methods'] });
    },
  });
}

/** Valida la definición contra el motor. */
export function useValidateVersion(versionId: string) {
  return useMutation({
    mutationFn: () =>
      apiRequest<ValidationReport>(`/v1/versions/${versionId}/validate`, { method: 'POST' }),
  });
}

/** Ejecuta el método en el laboratorio de pruebas. */
export function useLaboratoryRun() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload: { version_id: string; session_id?: string; inputs: Record<string, unknown> }) =>
      apiRequest<Run>('/v1/runs/laboratory', { method: 'POST', body: payload }),
    onSuccess: (run) => {
      void queryClient.invalidateQueries({ queryKey: ['versions', run.version_id, 'runs'] });
    },
  });
}
