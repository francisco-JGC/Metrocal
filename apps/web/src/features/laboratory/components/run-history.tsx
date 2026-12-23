import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import type { Difference, Run } from '@/features/methods/api/types';

export interface RunHistoryProps {
  runs: Run[];
  currentRunId: string | null;
  comparison: { against: Run; differences: Difference[] } | null;
  onCompare: (run: Run) => void;
  limit?: number;
}

/**
 * Historial de ejecuciones y comparación entre dos de ellas.
 *
 * Las ejecuciones son inmutables: editar una fórmula no altera las anteriores.
 */
export function RunHistory({
  runs,
  currentRunId,
  comparison,
  onCompare,
  limit = 8,
}: RunHistoryProps) {
  if (runs.length === 0) return null;

  return (
    <Card>
      <CardHeader>
        <CardTitle>Historial de ejecuciones</CardTitle>
        <CardDescription>
          Las ejecuciones son inmutables: cambiar una fórmula no altera las anteriores.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <ul className="space-y-2 text-sm">
          {runs.slice(0, limit).map((run) => (
            <li
              key={run.id}
              className="border-border flex flex-wrap items-center gap-2 border-b pb-2"
            >
              <span className="font-mono text-xs">{run.id.slice(0, 8)}</span>
              <Badge variant="outline">{run.kind}</Badge>
              <span className="text-muted-foreground text-xs">
                {new Date(run.created_at).toLocaleString('es-MX')}
              </span>
              {currentRunId && run.id !== currentRunId ? (
                <Button
                  size="sm"
                  variant="ghost"
                  className="ml-auto"
                  onClick={() => onCompare(run)}
                >
                  Comparar con la actual
                </Button>
              ) : null}
            </li>
          ))}
        </ul>

        {comparison ? (
          <section className="mt-3">
            <h3 className="text-sm font-medium">
              Diferencias contra {comparison.against.id.slice(0, 8)}
            </h3>
            {comparison.differences.length === 0 ? (
              <p className="text-muted-foreground text-sm">
                Ninguna: ambas ejecuciones producen los mismos valores.
              </p>
            ) : (
              <table className="mt-2 w-full text-xs">
                <thead>
                  <tr className="text-muted-foreground border-border border-b text-left">
                    <th scope="col" className="py-1 pr-2 font-medium">
                      Variable
                    </th>
                    <th scope="col" className="py-1 pr-2 font-medium">
                      Antes
                    </th>
                    <th scope="col" className="py-1 pr-2 font-medium">
                      Después
                    </th>
                    <th scope="col" className="py-1 font-medium">
                      Diferencia
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {comparison.differences.map((difference) => (
                    <tr key={difference.variable} className="border-border border-b">
                      <td className="py-1 pr-2 font-mono">{difference.variable}</td>
                      <td className="py-1 pr-2 font-mono">{String(difference.before ?? '—')}</td>
                      <td className="py-1 pr-2 font-mono">{String(difference.after ?? '—')}</td>
                      <td className="py-1 font-mono">
                        {difference.comparable ? difference.absolute_difference : 'no comparable'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </section>
        ) : null}
      </CardContent>
    </Card>
  );
}
