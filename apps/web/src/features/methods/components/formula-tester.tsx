import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { FlaskConical } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { runsQuery, usePreviewFormula } from '../api/methods.queries';

export interface FormulaTesterProps {
  versionId: string;
  /** Fórmula en edición (la que se prueba). */
  formula: string;
  /** Fórmula guardada, para comparar el resultado de ambas. */
  savedFormula?: string;
}

/**
 * Prueba una fórmula con datos de ejemplo reales: toma las entradas de una
 * ejecución histórica como contexto y evalúa la expresión en el motor, sin
 * persistir nada. Si hay una fórmula guardada distinta, evalúa ambas y
 * muestra la comparación.
 */
export function FormulaTester({ versionId, formula, savedFormula }: FormulaTesterProps) {
  const runs = useQuery(runsQuery(versionId));
  const current = usePreviewFormula(versionId);
  const previous = usePreviewFormula(versionId);
  const [baseRun, setBaseRun] = useState('');

  const items = runs.data?.items ?? [];
  const selectedRun = baseRun || items[0]?.id || '';
  const changed = savedFormula !== undefined && savedFormula !== formula;

  function test() {
    if (!selectedRun || !formula.trim()) return;
    current.mutate({ formula, base_run_id: selectedRun });
    if (changed && savedFormula) {
      previous.mutate({ formula: savedFormula, base_run_id: selectedRun });
    } else {
      previous.reset();
    }
  }

  const describe = (preview: typeof current) => {
    if (preview.isPending) return 'evaluando…';
    if (preview.isError) return `error: ${String(preview.error)}`;
    const data = preview.data;
    if (!data) return null;
    if (data.status !== 'ok') {
      const detail = data.error_detail?.['detail'];
      return `no evaluó: ${typeof detail === 'string' ? detail : data.status}`;
    }
    const value = data.value?.kind === 'number' || data.value?.kind === 'text'
      ? String(data.value.value)
      : (data.value?.kind ?? 'sin valor');
    return value;
  };

  if (items.length === 0) {
    return (
      <p className="text-muted-foreground text-xs">
        Para probar fórmulas con datos de ejemplo se necesita al menos una ejecución
        histórica de esta versión.
      </p>
    );
  }

  return (
    <div className="border-border space-y-2 rounded-md border p-3">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <FlaskConical aria-hidden className="size-4" />
        <span className="font-medium">Probar con datos de ejemplo</span>
        <select
          aria-label="Ejecución base"
          className="border-input bg-background h-8 rounded-md border px-2 text-xs"
          value={selectedRun}
          onChange={(event) => setBaseRun(event.target.value)}
        >
          {items.map((run) => (
            <option key={run.id} value={run.id}>
              {run.created_at.slice(0, 19).replace('T', ' ')} · {run.id.slice(0, 8)}
            </option>
          ))}
        </select>
        <Button size="sm" variant="outline" onClick={test} disabled={current.isPending}>
          Probar
        </Button>
      </div>
      {current.data || current.isPending || current.isError ? (
        <div className="space-y-1 font-mono text-xs">
          <p>
            <Badge variant="secondary" className="mr-2">
              {changed ? 'fórmula en edición' : 'resultado'}
            </Badge>
            {describe(current)}
          </p>
          {changed && (previous.data || previous.isPending) ? (
            <p>
              <Badge variant="outline" className="mr-2">
                fórmula guardada
              </Badge>
              {describe(previous)}
            </p>
          ) : null}
        </div>
      ) : null}
      <p className="text-muted-foreground text-[11px]">
        La prueba ejecuta el método completo con las entradas de la ejecución elegida y
        no persiste nada. Los valores son provisionales.
      </p>
    </div>
  );
}
