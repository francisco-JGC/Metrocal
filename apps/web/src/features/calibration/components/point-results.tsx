import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import type { EngineValue, Run } from '@/features/methods/api/types';

/** Fila de presentación por punto de calibración del método NI-MCIT-B-01. */
interface PointRow {
  fila: number;
  masa: unknown;
  indicacion: unknown;
  error: unknown;
  k: unknown;
  incertidumbre: unknown;
  cmc: unknown;
}

function scalar(values: Record<string, EngineValue> | null | undefined, key: string): unknown {
  const held = values?.[key];
  return held && 'value' in held ? held.value : undefined;
}

/**
 * Resultados por punto, leídos de la ejecución persistida (filas T..Y de la
 * zona de resultados del método importado). Las filas sin indicación —puntos
 * no usados en esta calibración— no se muestran.
 */
export function PointResults({ run }: { run: Run }) {
  const values = run.intermediate;
  const rows: PointRow[] = [];
  for (let index = 21; index <= 31; index += 1) {
    const indicacion = scalar(values, `c_ku_e_u${index}`);
    if (indicacion === undefined || indicacion === '') continue;
    rows.push({
      fila: index - 20,
      masa: scalar(values, `c_ku_e_t${index}`),
      indicacion,
      error: scalar(values, `c_ku_e_v${index}`),
      k: scalar(values, `c_ku_e_w${index}`),
      incertidumbre: scalar(values, `c_ku_e_x${index}`),
      cmc: scalar(values, `c_ku_e_y${index}`),
    });
  }
  if (rows.length === 0) return null;

  const format = (value: unknown): string =>
    typeof value === 'number' ? String(value) : value === '' || value === undefined ? '—' : String(value);

  return (
    <Card>
      <CardHeader>
        <CardTitle>Resultados por punto</CardTitle>
        <CardDescription>
          Valores sin redondear de la ejecución persistida; la fila 1 es el punto cero.
          Resultados provisionales: el método está pendiente de aprobación metrológica.
        </CardDescription>
      </CardHeader>
      <CardContent className="overflow-x-auto">
        <table className="w-full min-w-max border-collapse text-sm">
          <thead>
            <tr className="border-border border-b text-left">
              <th className="py-1.5 pr-3 font-medium">Fila</th>
              <th className="py-1.5 pr-3 font-medium">Masa convencional</th>
              <th className="py-1.5 pr-3 font-medium">Indicación corregida</th>
              <th className="py-1.5 pr-3 font-medium">Error</th>
              <th className="py-1.5 pr-3 font-medium">k</th>
              <th className="py-1.5 pr-3 font-medium">U expandida</th>
              <th className="py-1.5 pr-3 font-medium">CMC</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.fila} className="border-border/60 border-b">
                <td className="py-1 pr-3 tabular-nums">{row.fila}</td>
                <td className="py-1 pr-3 tabular-nums">{format(row.masa)}</td>
                <td className="py-1 pr-3 tabular-nums">{format(row.indicacion)}</td>
                <td className="py-1 pr-3 tabular-nums">{format(row.error)}</td>
                <td className="py-1 pr-3 tabular-nums">{format(row.k)}</td>
                <td className="py-1 pr-3 tabular-nums">{format(row.incertidumbre)}</td>
                <td className="py-1 pr-3 tabular-nums">{format(row.cmc)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </CardContent>
    </Card>
  );
}
