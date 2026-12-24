import { toast } from 'sonner';

/**
 * Feedback uniforme de mutaciones (patrón de la casa):
 * `toast.loading('Guardando…') → success/error`, con el detalle del error
 * legible. Devuelve funciones para resolver el aviso.
 */
export function savingToast(message = 'Guardando información…') {
  const id = toast.loading(message);
  return {
    success: (text: string) => toast.success(text, { id }),
    error: (error: unknown, text = 'No fue posible guardar') =>
      toast.error(text, { id, description: String(error) }),
  };
}
