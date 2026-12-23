import { Badge } from '@/components/ui/badge';
import { describeValue, type EngineValue } from '../api/types';

export interface ResultListProps {
  values: Record<string, EngineValue>;
  /** Variables cuyo valor depende de una regla sin aprobar. */
  provisional?: string[];
  layout?: 'grid' | 'list';
}

/**
 * Lista de resultados de una ejecución.
 *
 * Un valor ausente se muestra como tal: nunca se rellena con cero.
 */
export function ResultList({ values, provisional = [], layout = 'grid' }: ResultListProps) {
  const entries = Object.entries(values).sort(([a], [b]) => a.localeCompare(b));
  if (entries.length === 0) {
    return <p className="text-muted-foreground text-sm">Sin resultados publicables.</p>;
  }
  const pending = new Set(provisional);

  return (
    <dl className={layout === 'grid' ? 'grid gap-2 sm:grid-cols-2' : 'space-y-2'}>
      {entries.map(([key, value]) => (
        <div
          key={key}
          className="border-border flex items-center justify-between gap-2 rounded-md border p-2"
        >
          <dt className="font-mono text-xs">
            {key}
            {pending.has(key) ? (
              <Badge variant="warning" className="ml-2">
                provisional
              </Badge>
            ) : null}
          </dt>
          <dd className="font-mono text-sm">{describeValue(value)}</dd>
        </div>
      ))}
    </dl>
  );
}
