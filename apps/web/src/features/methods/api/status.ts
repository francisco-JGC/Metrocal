import type { VersionStatus } from './types';

/** Variantes visuales admitidas por el componente `Badge`. */
type BadgeVariant = 'default' | 'secondary' | 'success' | 'warning' | 'outline' | 'destructive';

/** Etiqueta y color de cada estado del ciclo de vida de una versión. */
export const VERSION_STATUS: Record<VersionStatus, { label: string; variant: BadgeVariant }> = {
  draft: { label: 'Borrador', variant: 'secondary' },
  in_validation: { label: 'En validación', variant: 'warning' },
  in_review: { label: 'En revisión', variant: 'warning' },
  approved: { label: 'Aprobada', variant: 'success' },
  current: { label: 'Vigente', variant: 'success' },
  retired: { label: 'Retirada', variant: 'outline' },
};
