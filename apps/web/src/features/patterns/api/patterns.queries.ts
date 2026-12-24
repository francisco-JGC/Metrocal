import { queryOptions, useMutation, useQueryClient } from '@tanstack/react-query';
import { apiRequest } from '@/lib/api-client';

/** Patrón del catálogo de un método (masa patrón, termohigrómetro…). */
export interface Pattern {
  id: string;
  method_code: string;
  equipment: string;
  code: string;
  brand: string;
  traceability: string;
  certificate: string;
  usage_type: string;
  next_calibration: string;
  active: boolean;
  created_at: string;
  updated_at: string;
}

/** Datos editables de un patrón. */
export interface PatternBody {
  equipment: string;
  code: string;
  brand: string;
  traceability: string;
  certificate: string;
  usage_type: string;
  next_calibration: string;
}

/** Catálogo de patrones del método (incluye el compartido entre métodos). */
export function patternsQuery(methodCode: string) {
  return queryOptions({
    queryKey: ['methods', methodCode, 'patterns'] as const,
    queryFn: ({ signal }) =>
      apiRequest<{ items: Pattern[] }>(
        `/v1/methods/${encodeURIComponent(methodCode)}/patterns`,
        { signal },
      ),
    enabled: methodCode.length > 0,
  });
}

function useInvalidate() {
  const queryClient = useQueryClient();
  return () => void queryClient.invalidateQueries({ queryKey: ['methods'] });
}

/** Alta de un patrón en el catálogo del método. */
export function useCreatePattern(methodCode: string) {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (body: PatternBody) =>
      apiRequest<Pattern>(`/v1/methods/${encodeURIComponent(methodCode)}/patterns`, {
        method: 'POST',
        body,
      }),
    onSuccess: invalidate,
  });
}

/** Edición de un patrón existente. */
export function useUpdatePattern() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({ id, ...body }: PatternBody & { id: string }) =>
      apiRequest<Pattern>(`/v1/patterns/${id}`, { method: 'PUT', body }),
    onSuccess: invalidate,
  });
}

/** Habilitar o inhabilitar un patrón (jamás se borra: trazabilidad). */
export function useSetPatternStatus() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({ id, active }: { id: string; active: boolean }) =>
      apiRequest<Pattern>(`/v1/patterns/${id}/status`, { method: 'PATCH', body: { active } }),
    onSuccess: invalidate,
  });
}

/** Alta de masa patrón CALCULABLE: datos tecleados; el resto se deriva con
 * las fórmulas extraídas del método (BD Patron). */
export interface CalculablePatternBody {
  code: string;
  brand: string;
  class: string;
  nominal_mass: number;
  certificate_error: number;
  certificate_uncertainty: number;
  material: string;
  calibration_date: string;
  traceability: string;
  certificate: string;
  usage_type: string;
  next_calibration: string;
}

/** Valores derivados por el método al dar de alta la masa. */
export interface CalculablePatternDerived {
  conventional_mass: number;
  drift_max: number;
  drift_uncertainty: number;
  mpe: number;
  density: number;
  density_uncertainty: number;
  upper_limit: number;
  lower_limit: number;
}

export function useCreateCalculablePattern(versionId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: CalculablePatternBody) =>
      apiRequest<{ code: string; derived: CalculablePatternDerived }>(
        `/v1/versions/${versionId}/calculable-patterns`,
        { method: 'POST', body },
      ),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['methods'] });
      void queryClient.invalidateQueries({ queryKey: ['versions', versionId] });
    },
  });
}

/** Alta de equipo ambiental calculable (termohigrómetro/barómetro): las diez
 * columnas del rango de BD Patron más la ficha de catálogo compartido. */
export interface AmbientPatternBody {
  code: string;
  brand: string;
  t_max: number;
  t_resolution: number;
  rh_resolution: number;
  t_accuracy: number;
  rh_accuracy: number;
  t_uncertainty: number;
  rh_uncertainty: number;
  calibration_date: string;
  equipment: string;
  traceability: string;
  certificate: string;
  usage_type: string;
  next_calibration: string;
}

export function useCreateAmbientPattern(versionId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: AmbientPatternBody) =>
      apiRequest<{ code: string }>(`/v1/versions/${versionId}/ambient-patterns`, {
        method: 'POST',
        body,
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['methods'] });
      void queryClient.invalidateQueries({ queryKey: ['versions', versionId] });
    },
  });
}
