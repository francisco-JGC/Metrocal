import { createFileRoute, Link } from '@tanstack/react-router';
import { Play } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { definitionQuery } from '@/features/methods/api/methods.queries';
import { MeasurementInput } from '@/features/methods/components/measurement-input';
import { ResultList } from '@/features/methods/components/result-list';
import { TraceView } from '@/features/audit/components/trace-view';
import { RunHistory } from '@/features/laboratory/components/run-history';
import { useLaboratory } from '@/features/laboratory/hooks/use-laboratory';

export const Route = createFileRoute('/laboratory/$id')({
  loader: ({ context, params }) => context.queryClient.ensureQueryData(definitionQuery(params.id)),
  component: LaboratoryPage,
});

/**
 * Laboratorio de pruebas del metrólogo: ejecutar sin crear una calibración
 * oficial. Solo compone; la lógica está en `useLaboratory`.
 */
function LaboratoryPage() {
  const { id } = Route.useParams();
  const laboratory = useLaboratory(id);
  const definition = laboratory.definition.data;

  if (!definition) return <p className="text-muted-foreground text-sm">Cargando…</p>;

  const run = laboratory.currentRun;

  return (
    <div className="space-y-5">
      <header className="space-y-1">
        <Link
          to="/versions/$id"
          params={{ id }}
          className="text-muted-foreground text-xs hover:underline"
        >
          ← {definition.version.label}
        </Link>
        <h1 className="text-lg font-semibold">Laboratorio de pruebas</h1>
        <p className="text-muted-foreground text-sm">
          Ejecuta el método sin crear una calibración oficial. Los resultados no sustentan ningún
          certificado.
        </p>
      </header>

      <Card>
        <CardHeader>
          <CardTitle>Entradas</CardTitle>
          <CardDescription>
            Un campo vacío se envía como <strong>ausente</strong>, nunca como cero.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {laboratory.inputVariables.length === 0 ? (
            <p className="text-muted-foreground text-sm">La versión no declara entradas.</p>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2">
              {laboratory.inputVariables.map((variable) => (
                <MeasurementInput
                  key={variable.key}
                  variable={variable}
                  value={laboratory.rawValues[variable.key] ?? ''}
                  onChange={(value) => laboratory.setValue(variable.key, value)}
                />
              ))}
            </div>
          )}
          <Button onClick={laboratory.execute} disabled={laboratory.executing}>
            <Play aria-hidden />
            {laboratory.executing ? 'Ejecutando…' : 'Ejecutar en el motor'}
          </Button>
        </CardContent>
      </Card>

      {laboratory.executionError ? (
        <p role="alert" className="text-destructive text-sm">
          La ejecución falló: {String(laboratory.executionError)}
        </p>
      ) : null}

      {run ? (
        <Card>
          <CardHeader>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <CardTitle>Resultados</CardTitle>
                <CardDescription>
                  Ejecución {run.id.slice(0, 8)} · {run.duration_ms} ms
                </CardDescription>
              </div>
              <div className="flex gap-2">
                <Badge variant={run.status === 'ok' ? 'success' : 'destructive'}>
                  {run.status}
                </Badge>
                {(run.provisional?.length ?? 0) > 0 ? (
                  <Badge variant="warning">provisional</Badge>
                ) : null}
              </div>
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            {run.status === 'ok' ? (
              <ResultList values={run.results} provisional={run.provisional ?? []} />
            ) : (
              <pre className="bg-muted/40 overflow-x-auto rounded-md p-3 text-xs">
                {JSON.stringify(run.error_detail, null, 2)}
              </pre>
            )}

            <details>
              <summary className="cursor-pointer text-sm font-medium">
                Auditoría del cálculo
              </summary>
              <div className="mt-3">
                <TraceView run={run} />
              </div>
            </details>
          </CardContent>
        </Card>
      ) : null}

      <RunHistory
        runs={laboratory.history.data?.items ?? []}
        currentRunId={run?.id ?? null}
        comparison={laboratory.comparison}
        onCompare={laboratory.compareWith}
      />
    </div>
  );
}
