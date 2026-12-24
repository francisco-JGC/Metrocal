import { useMemo, useState } from 'react';
import { Minus, Plus } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import type { Pattern } from '@/features/patterns/api/patterns.queries';
import type { BlockRow } from '../hooks/use-definition-capture';

export interface LinearityPointsProps {
  /** Filas de linealidad: índice 0 = punto cero de la plantilla. */
  rows: BlockRow[];
  /** Composición por punto: compositions[0] = punto 1 … compositions[9] = punto 10. */
  compositions: BlockRow[][];
  /** Catálogo de masas patrón del método (activas e inactivas). */
  massPatterns: Pattern[];
  /** Códigos con valores metrológicos en la tabla de referencia del método. */
  knownCodes: Set<string>;
  /** Σ de masa nominal del punto, si todos sus códigos tienen valores. */
  nominalOf: (point: number) => number | null;
  onCell: (row: number, column: string, value: string) => void;
  onCompositionCode: (point: number, index: number, value: string) => void;
  onAddComposition: (point: number) => void;
  onRemoveComposition: (point: number, index: number) => void;
  /** Borra por completo el último punto (lecturas y composición). */
  onClearPoint: (point: number) => void;
  disabled: boolean;
}

const MAX_POINTS = 10;

/**
 * Puntos de calibración como en la toma de datos real: siempre hay un punto;
 * «Agregar punto» suma hasta diez y el último agregado puede eliminarse. Cada
 * punto lleva su composición de masas patrón (uno o varios códigos del
 * catálogo) y la cantidad capturada es la misma que muestran los resultados
 * y el certificado.
 */
export function LinearityPoints({
  rows,
  compositions,
  massPatterns,
  knownCodes,
  nominalOf,
  onCell,
  onCompositionCode,
  onAddComposition,
  onRemoveComposition,
  onClearPoint,
  disabled,
}: LinearityPointsProps) {
  // Un punto con datos siempre es visible; «agregar» extiende por encima.
  const lastWithData = useMemo(() => {
    let last = 1;
    for (let point = 1; point <= MAX_POINTS; point += 1) {
      const row = rows[point] ?? {};
      const hasReading =
        (row['indicacion'] ?? '').trim() !== '' || (row['sin_carga'] ?? '').trim() !== '';
      const hasComposition = (compositions[point - 1] ?? []).some(
        (comp) => (comp['codigo'] ?? '').trim() !== '',
      );
      if (hasReading || hasComposition) last = point;
    }
    return last;
  }, [rows, compositions]);
  const [added, setAdded] = useState(1);
  const visible = Math.max(added, lastWithData);

  const codeSelect = (point: number, index: number, value: string) => {
    const unknown =
      value !== '' && !massPatterns.some((pattern) => pattern.code === value);
    return (
      <div key={index} className="flex items-center gap-1">
        <select
          aria-label={`composición punto ${point} masa ${index + 1}`}
          className="border-input bg-background h-9 w-full min-w-56 rounded-md border px-2 text-sm"
          value={value}
          onChange={(event) => onCompositionCode(point, index, event.target.value)}
          disabled={disabled}
        >
          <option value="">— elija la masa patrón —</option>
          {massPatterns.map((pattern) => (
            <option key={pattern.id} value={pattern.code} disabled={!pattern.active}>
              {pattern.code} — {pattern.usage_type}
              {pattern.active ? '' : ' (inhabilitado)'}
            </option>
          ))}
          {unknown ? <option value={value}>{value} (histórico)</option> : null}
        </select>
        {index > 0 && !disabled ? (
          <Button
            size="icon"
            variant="ghost"
            aria-label={`quitar masa ${index + 1} del punto ${point}`}
            onClick={() => onRemoveComposition(point, index)}
          >
            <Minus aria-hidden />
          </Button>
        ) : null}
        {value !== '' && !knownCodes.has(value.trim()) ? (
          <Badge variant="warning">sin valores</Badge>
        ) : null}
      </div>
    );
  };

  return (
    <section className="space-y-2">
      <h2 className="flex items-center gap-2 text-sm font-semibold">
        Puntos de calibración
        <Badge variant="outline">
          {visible} de {MAX_POINTS}
        </Badge>
      </h2>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="text-muted-foreground border-border border-b text-left text-xs">
              <th className="px-2 py-1.5 font-medium">Punto</th>
              <th className="px-2 py-1.5 font-medium">Composición de puntos</th>
              <th className="px-2 py-1.5 font-medium">Indicación IL</th>
              <th className="px-2 py-1.5 font-medium">Sin indicación de carga</th>
            </tr>
          </thead>
          <tbody>
            {/* Punto cero: el ajuste en vacío que la plantilla trae fijo. */}
            <tr className="border-border border-b">
              <td className="text-muted-foreground px-2 py-1.5">0</td>
              <td className="text-muted-foreground px-2 py-1.5 text-xs">
                ajuste de cero (sin carga)
              </td>
              <td className="px-2 py-1.5">
                <Input
                  aria-label="linealidad fila 1 indicacion"
                  inputMode="decimal"
                  value={rows[0]?.['indicacion'] ?? ''}
                  onChange={(event) => onCell(0, 'indicacion', event.target.value)}
                  disabled={disabled}
                  className="h-9 w-32"
                />
              </td>
              <td className="px-2 py-1.5">
                <Input
                  aria-label="linealidad fila 1 sin_carga"
                  inputMode="decimal"
                  value={rows[0]?.['sin_carga'] ?? ''}
                  onChange={(event) => onCell(0, 'sin_carga', event.target.value)}
                  disabled={disabled}
                  className="h-9 w-32"
                />
              </td>
            </tr>
            {Array.from({ length: visible }, (_, index) => index + 1).map((point) => {
              const composition = compositions[point - 1] ?? [];
              const selects = composition.length > 0 ? composition : [{}];
              const nominal = nominalOf(point);
              return (
                <tr key={point} className="border-border border-b align-top">
                  <td className="px-2 py-1.5 font-medium">{point}</td>
                  <td className="space-y-1 px-2 py-1.5">
                    {selects.map((comp, index) =>
                      codeSelect(point, index, comp['codigo'] ?? ''),
                    )}
                    <div className="flex items-center gap-2">
                      {!disabled ? (
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => onAddComposition(point)}
                        >
                          <Plus aria-hidden /> masa
                        </Button>
                      ) : null}
                      {nominal !== null ? (
                        <span className="text-muted-foreground text-xs">
                          Σ nominal: {nominal} g
                        </span>
                      ) : null}
                    </div>
                  </td>
                  <td className="px-2 py-1.5">
                    <Input
                      aria-label={`linealidad fila ${point + 1} indicacion`}
                      inputMode="decimal"
                      value={rows[point]?.['indicacion'] ?? ''}
                      onChange={(event) => onCell(point, 'indicacion', event.target.value)}
                      disabled={disabled}
                      className="h-9 w-32"
                    />
                  </td>
                  <td className="px-2 py-1.5">
                    <Input
                      aria-label={`linealidad fila ${point + 1} sin_carga`}
                      inputMode="decimal"
                      value={rows[point]?.['sin_carga'] ?? ''}
                      onChange={(event) => onCell(point, 'sin_carga', event.target.value)}
                      disabled={disabled}
                      className="h-9 w-32"
                    />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {!disabled ? (
        <div className="flex gap-2">
          <Button
            size="sm"
            variant="outline"
            onClick={() => setAdded(Math.min(MAX_POINTS, visible + 1))}
            disabled={visible >= MAX_POINTS}
          >
            <Plus aria-hidden /> Agregar punto
          </Button>
          {visible > 1 ? (
            <Button
              size="sm"
              variant="ghost"
              onClick={() => {
                onClearPoint(visible);
                setAdded(Math.max(1, visible - 1));
              }}
            >
              <Minus aria-hidden /> Eliminar punto {visible}
            </Button>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
