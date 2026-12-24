import { useMemo, useState } from 'react';
import { createFileRoute, Link } from '@tanstack/react-router';
import { useQuery } from '@tanstack/react-query';
import { Save } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { definitionQuery, useUpsertVariable } from '@/features/methods/api/methods.queries';
import { engineKey } from '@/features/methods/api/engine-values';
import { SUBPROCESSES, semanticName, subprocessOf } from '@/features/methods/semantics.gen';
import { useSession } from '@/features/auth/hooks/use-session';
import { savingToast } from '@/lib/feedback';
import type { Variable } from '@/features/methods/api/types';

export const Route = createFileRoute('/parameters/$versionId')({
  loader: ({ context, params }) =>
    context.queryClient.ensureQueryData(definitionQuery(params.versionId)),
  component: ParametersPage,
});

/** Texto editable del valor de una constante. */
function constantText(value: unknown): string {
  if (value === null || value === undefined) return '';
  if (typeof value === 'boolean') return value ? 'verdadero' : 'falso';
  return String(value);
}

/**
 * Parámetros del método: las constantes (coeficientes CMC, densidades de
 * referencia, conmutadores) editables como datos, agrupadas por subproceso y
 * con su nombre metrológico. Aquí no se ve ni se toca ninguna fórmula; la
 * fórmula, la procedencia y el resto de la variable se conservan intactos.
 */
function ParametersPage() {
  const { versionId } = Route.useParams();
  const session = useSession();
  const definition = useQuery(definitionQuery(versionId)).data;
  const upsert = useUpsertVariable(versionId);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [savedKey, setSavedKey] = useState('');

  const editable =
    session.canConfigure &&
    (definition?.version.status === 'draft' || definition?.version.status === 'in_validation');

  const grouped = useMemo(() => {
    const groups = new Map<string, Variable[]>();
    for (const variable of definition?.variables ?? []) {
      if (variable.role !== 'constant') continue;
      const key = subprocessOf(engineKey(variable));
      groups.set(key, [...(groups.get(key) ?? []), variable]);
    }
    return groups;
  }, [definition?.variables]);

  if (!definition) return <p className="text-muted-foreground text-sm">Cargando…</p>;

  const save = (variable: Variable) => {
    const qualified = engineKey(variable);
    const text = (drafts[qualified] ?? '').trim();
    // Una constante vacía es un dato ausente, nunca un cero.
    let value: unknown = null;
    if (text !== '') {
      if (variable.data_type === 'number') {
        const parsed = Number(text);
        if (!Number.isFinite(parsed)) return;
        value = parsed;
      } else if (variable.data_type === 'boolean') {
        value = text === 'verdadero' || text === 'true';
      } else {
        value = text;
      }
    }
    setSavedKey('');
    const feedback = savingToast();
    upsert.mutate(
      { ...variable, constant_value: value },
      {
        onError: (error) => feedback.error(error),
        onSuccess: () => {
          feedback.success('Parámetro guardado.');
          setSavedKey(qualified);
          setDrafts((current) => {
            const next = { ...current };
            delete next[qualified];
            return next;
          });
        },
      },
    );
  };

  const order = Object.keys(SUBPROCESSES).filter((key) => grouped.has(key));

  return (
    <div className="space-y-5">
      <header className="space-y-1">
        <Link
          to="/versions/$id"
          params={{ id: versionId }}
          className="text-muted-foreground text-xs hover:underline"
        >
          ← {definition.method.code} · {definition.version.label}
        </Link>
        <h1 className="text-lg font-semibold">Parámetros del método</h1>
        <p className="text-muted-foreground text-sm">
          Las constantes del método, editables como datos y sin fórmulas a la vista. Un campo
          vacío es un dato ausente, nunca un cero. Cada cambio queda auditado con su antes y su
          después.
        </p>
        {!editable ? (
          <p className="text-sm text-amber-700 dark:text-amber-400">
            Esta versión no es editable ({definition.version.status}); para cambiar sus
            parámetros, clónela primero.
          </p>
        ) : null}
      </header>

      {upsert.isError ? <p className="text-destructive text-sm">{String(upsert.error)}</p> : null}

      {order.map((subprocess) => (
        <Card key={subprocess}>
          <CardHeader>
            <CardTitle className="text-base">{SUBPROCESSES[subprocess]}</CardTitle>
          </CardHeader>
          <CardContent>
            <ul className="divide-border divide-y">
              {(grouped.get(subprocess) ?? []).map((variable) => {
                const qualified = engineKey(variable);
                const current = constantText(variable.constant_value);
                const draft = drafts[qualified];
                const dirty = draft !== undefined && draft !== current;
                return (
                  <li key={qualified} className="flex flex-wrap items-center gap-3 py-2">
                    <div className="min-w-56 flex-1">
                      <p className="text-sm font-medium">
                        {semanticName(qualified)}
                        {variable.unit ? (
                          <span className="text-muted-foreground font-normal">
                            {' '}
                            ({variable.unit})
                          </span>
                        ) : null}
                      </p>
                      {variable.description ? (
                        <p className="text-muted-foreground text-xs">{variable.description}</p>
                      ) : null}
                    </div>
                    <Input
                      aria-label={`valor de ${semanticName(qualified)}`}
                      value={draft ?? current}
                      onChange={(event) =>
                        setDrafts((held) => ({ ...held, [qualified]: event.target.value }))
                      }
                      disabled={!editable}
                      className="w-44"
                    />
                    {editable ? (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => save(variable)}
                        disabled={!dirty || upsert.isPending}
                      >
                        <Save aria-hidden /> Guardar
                      </Button>
                    ) : null}
                    {savedKey === qualified ? (
                      <Badge variant="outline" className="text-green-700 dark:text-green-400">
                        guardado
                      </Badge>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          </CardContent>
        </Card>
      ))}

      {order.length === 0 ? (
        <p className="text-muted-foreground text-sm">El método no declara constantes.</p>
      ) : null}
    </div>
  );
}
