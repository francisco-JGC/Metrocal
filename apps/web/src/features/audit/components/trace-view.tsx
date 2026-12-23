import { Badge } from '@/components/ui/badge';
import { describeValue, type Run } from '@/features/methods/api/types';

export interface TraceViewProps {
  run: Run;
}

/**
 * Auditoría matemática de una ejecución.
 *
 * Muestra información **real** devuelta por el motor y persistida por el
 * backend: fórmula, sustitución de valores, valor crudo y formateado,
 * unidad y política. No se genera ninguna explicación artificial.
 */
export function TraceView({ run }: TraceViewProps) {
  const entries = run.trace?.entries ?? [];
  const provisional = new Set(run.provisional ?? []);

  if (entries.length === 0) {
    return (
      <p className="text-muted-foreground text-sm">
        Esta ejecución no tiene traza: terminó con estado <code>{run.status}</code>.
      </p>
    );
  }

  return (
    <div className="space-y-3">
      <p className="text-muted-foreground text-xs">
        Motor {run.engine_version} · núcleo {run.core_version} · funciones {run.functions_version} ·
        ejecutada el {new Date(run.created_at).toLocaleString('es-MX')}
      </p>

      <ol className="space-y-2">
        {entries.map((entry) => (
          <li
            key={entry.operation_id}
            className="border-border bg-card rounded-md border p-3 text-sm"
          >
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-muted-foreground font-mono text-xs">
                {String(entry.sequence).padStart(3, '0')}
              </span>
              <span className="font-mono text-xs font-medium">{entry.variable}</span>
              <Badge variant="outline">{entry.role}</Badge>
              {entry.unit ? <Badge variant="secondary">{entry.unit}</Badge> : null}
              {provisional.has(entry.variable) ? (
                <Badge variant="warning">provisional</Badge>
              ) : null}
            </div>

            {entry.expression ? (
              <dl className="mt-2 grid gap-1 text-xs sm:grid-cols-[9rem_1fr]">
                <dt className="text-muted-foreground">Fórmula</dt>
                <dd className="font-mono">{entry.expression}</dd>
                <dt className="text-muted-foreground">Sustitución</dt>
                <dd className="font-mono">{entry.substituted}</dd>
                <dt className="text-muted-foreground">Valor sin formatear</dt>
                <dd className="font-mono">{describeValue(entry.raw_value)}</dd>
                <dt className="text-muted-foreground">Valor publicado</dt>
                <dd className="font-mono">{describeValue(entry.formatted_value)}</dd>
                <dt className="text-muted-foreground">Política</dt>
                <dd className="font-mono">{entry.policy_id}</dd>
                {entry.inputs.length > 0 ? (
                  <>
                    <dt className="text-muted-foreground">Depende de</dt>
                    <dd className="font-mono">
                      {entry.inputs
                        .map((input) => `${input.variable} = ${describeValue(input.value)}`)
                        .join(' · ')}
                    </dd>
                  </>
                ) : null}
              </dl>
            ) : (
              <p className="text-muted-foreground mt-1 text-xs">
                Valor capturado: <span className="font-mono">{describeValue(entry.raw_value)}</span>
              </p>
            )}
          </li>
        ))}
      </ol>

      {run.warnings.length > 0 ? (
        <div className="border-warning/40 bg-warning/10 rounded-md border p-3">
          <p className="text-sm font-medium">Advertencias</p>
          <ul className="mt-1 space-y-1 text-xs">
            {run.warnings.map((warning) => (
              <li key={`${warning.code}:${warning.context}`}>
                <span className="font-mono">{warning.code}</span> · {warning.context} —{' '}
                {warning.message}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  );
}
