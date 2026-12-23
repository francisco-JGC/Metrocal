import type { Variable } from '../api/types';

export interface MeasurementInputProps {
  variable: Variable;
  value: string;
  onChange: (value: string) => void;
  onBlur?: () => void;
  /** Alturas mayores para la captura en campo. */
  size?: 'default' | 'touch';
}

/**
 * Campo de captura de una medición.
 *
 * Mobile first: el teclado numérico se fuerza con `inputMode` y la altura
 * mínima respeta el objetivo táctil recomendado.
 */
export function MeasurementInput({
  variable,
  value,
  onChange,
  onBlur,
  size = 'default',
}: MeasurementInputProps) {
  const numeric = variable.data_type === 'number';
  const height = size === 'touch' ? 'h-12 text-base' : 'h-11';

  return (
    <label className="block">
      <span className="mb-1 block text-sm font-medium">
        {variable.key}
        {variable.unit ? (
          <span className="text-muted-foreground font-normal"> ({variable.unit})</span>
        ) : null}
      </span>
      <input
        className={`border-input bg-background numeric-input w-full rounded-md border px-3 ${height}`}
        inputMode={numeric ? 'decimal' : 'text'}
        type={numeric ? 'number' : 'text'}
        step="any"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        onBlur={onBlur}
        aria-describedby={variable.description ? `${variable.key}-help` : undefined}
      />
      {variable.description ? (
        <span id={`${variable.key}-help`} className="text-muted-foreground mt-1 block text-xs">
          {variable.description}
        </span>
      ) : null}
    </label>
  );
}
