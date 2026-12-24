/**
 * Formato del certificado derivado de la captura, nunca elegido a mano.
 *
 * Es la regla del sistema en producción (referencias, ni-mcit-b-01.service):
 * la hoja depende solo de la unidad de la escala — g→+ONA_kg, kg→+ONA_lb&kg,
 * lb→+ONA_kg&lb —; la tabla de conversión solo se imprime si se pidió en la
 * captura, y «¿Equipo acreditado?» afecta la nota del pie, no la hoja.
 */
export function certificateProfileFor(unit: string, available: string[]): string {
  const normalized = unit.trim().toLowerCase();
  const preferred =
    normalized === 'kg' ? '+ONA_lb_kg' : normalized === 'lb' ? '+ONA_kg_lb' : '+ONA_kg';
  if (available.includes(preferred)) return preferred;
  return available[0] ?? '';
}

/** Explicación visible de por qué se usa ese formato. */
export function certificateProfileReason(unit: string): string {
  const normalized = unit.trim().toLowerCase();
  return normalized === ''
    ? 'según la unidad de la escala capturada'
    : `según la unidad de la escala (${normalized})`;
}
