import { useMemo, useState } from 'react';
import { createFileRoute, Link } from '@tanstack/react-router';
import { useQuery } from '@tanstack/react-query';
import { ChevronDown, ChevronRight } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { definitionQuery, runsQuery, runQuery } from '@/features/methods/api/methods.queries';
import { engineKey } from '@/features/methods/api/engine-values';
import { SEMANTICS, SUBPROCESSES, semanticName, subprocessOf } from '@/features/methods/semantics.gen';
import { Equation } from '@/features/methods/components/equation';
import { SaveTemplateControl } from '@/features/methods/components/save-template';
import { useSession } from '@/features/auth/hooks/use-session';
import type { Variable } from '@/features/methods/api/types';

export const Route = createFileRoute('/subprocess/$versionId')({
  loader: ({ context, params }) =>
    context.queryClient.ensureQueryData(definitionQuery(params.versionId)),
  component: SubprocessPage,
});

const ROLE_LABEL: Record<string, string> = {
  input: 'entrada',
  constant: 'constante',
  intermediate: 'intermedia',
  result: 'resultado',
};

/**
 * El método organizado por subprocesos metrológicos comprensibles: por cada
 * variable, su nombre en español, su ecuación (KaTeX), sus dependencias con
 * nombre, su unidad y un valor de ejemplo de la última ejecución. La edición
 * avanzada del DSL sigue disponible, pero como funcionalidad adicional.
 */
function SubprocessPage() {
  const { versionId } = Route.useParams();
  const session = useSession();
  const definition = useQuery(definitionQuery(versionId)).data;
  const runs = useQuery(runsQuery(versionId));
  const lastRunId = runs.data?.items[0]?.id ?? '';
  const lastRun = useQuery(runQuery(lastRunId)).data;
  const [open, setOpen] = useState<string>('linealidad');
  const [expanded, setExpanded] = useState<string | null>(null);

  const grouped = useMemo(() => {
    const groups = new Map<string, Array<{ variable: Variable; qualified: string }>>();
    for (const variable of definition?.variables ?? []) {
      const qualified = engineKey(variable);
      const key = subprocessOf(qualified);
      const list = groups.get(key) ?? [];
      list.push({ variable, qualified });
      groups.set(key, list);
    }
    return groups;
  }, [definition?.variables]);

  if (!definition) return <p className="text-muted-foreground text-sm">Cargando…</p>;

  const exampleOf = (qualified: string): string | null => {
    const held = lastRun?.intermediate?.[qualified] ?? lastRun?.results?.[qualified];
    if (!held) return null;
    if (held.kind === 'number') return String(held.value);
    if (held.kind === 'text') return `"${String(held.value)}"`;
    if (held.kind === 'array') return `serie de ${held.value.length} valores`;
    return held.kind;
  };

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
        <h1 className="text-lg font-semibold">El método por subprocesos</h1>
        <p className="text-muted-foreground text-sm">
          Qué entra, qué se calcula y con qué ecuación, en lenguaje metrológico. Los
          valores de ejemplo proceden de la última ejecución. Para editar una fórmula:
          seleccione la variable y use «Editar en el panel avanzado».
        </p>
      </header>

      {Object.entries(SUBPROCESSES).map(([key, label]) => {
        const items = grouped.get(key) ?? [];
        if (items.length === 0) return null;
        const inputs = items.filter((item) => item.variable.role === 'input').length;
        const isOpen = open === key;
        return (
          <Card key={key}>
            <CardHeader
              className="cursor-pointer"
              onClick={() => setOpen(isOpen ? '' : key)}
            >
              <CardTitle className="flex items-center gap-2 text-base">
                {isOpen ? (
                  <ChevronDown aria-hidden className="size-4" />
                ) : (
                  <ChevronRight aria-hidden className="size-4" />
                )}
                {label}
                <Badge variant="outline">
                  {items.length} variables · {inputs} entradas
                </Badge>
              </CardTitle>
            </CardHeader>
            {isOpen ? (
              <CardContent className="space-y-2">
                {session.canConfigure ? (
                  <SaveTemplateControl
                    definition={definition}
                    subprocessKey={key}
                    subprocessLabel={label}
                  />
                ) : null}
                {items.map(({ variable, qualified }) => {
                  const pending = SEMANTICS[qualified]?.[2] ?? false;
                  const isExpanded = expanded === qualified;
                  const example = exampleOf(qualified);
                  return (
                    <div key={qualified} className="border-border rounded-md border p-2">
                      <button
                        type="button"
                        className="flex w-full flex-wrap items-center gap-2 text-left text-sm"
                        onClick={() => setExpanded(isExpanded ? null : qualified)}
                      >
                        <span className="font-medium">{semanticName(qualified)}</span>
                        <Badge variant="outline">{ROLE_LABEL[variable.role]}</Badge>
                        {variable.unit ? <Badge variant="secondary">{variable.unit}</Badge> : null}
                        {pending ? (
                          <Badge variant="warning">significado pendiente de confirmar</Badge>
                        ) : null}
                        {example !== null ? (
                          <span className="text-muted-foreground ml-auto font-mono text-xs">
                            ej.: {example.slice(0, 24)}
                          </span>
                        ) : null}
                      </button>
                      {isExpanded ? (
                        <div className="mt-2 space-y-2">
                          <p className="text-muted-foreground text-sm">
                            {variable.description}
                          </p>
                          {variable.formula ? (
                            <>
                              <Equation formula={variable.formula} />
                              <p className="text-muted-foreground text-xs">
                                Depende de:{' '}
                                {dependenciesOf(variable.formula, definition.variables)
                                  .map(semanticName)
                                  .join(' · ') || 'nada'}
                              </p>
                            </>
                          ) : (
                            <p className="text-muted-foreground text-xs">
                              Dato capturado o constante: no se calcula.
                            </p>
                          )}
                          {variable.provenance?.cell ? (
                            <p className="text-muted-foreground text-[11px]">
                              Procedencia (evidencia): {variable.provenance.sheet}!
                              {variable.provenance.cell}
                            </p>
                          ) : null}
                          <Button size="sm" variant="outline" asChild>
                            <Link to="/versions/$id" params={{ id: versionId }}>
                              Editar en el panel avanzado
                            </Link>
                          </Button>
                        </div>
                      ) : null}
                    </div>
                  );
                })}
              </CardContent>
            ) : null}
          </Card>
        );
      })}
    </div>
  );
}

/** Dependencias de una fórmula, por mención de identificadores conocidos. */
function dependenciesOf(formula: string, variables: Variable[]): string[] {
  const known = new Set(variables.map((variable) => engineKey(variable)));
  const found = new Set<string>();
  for (const match of formula.matchAll(/[A-Za-z_][A-Za-z0-9_]*/g)) {
    if (known.has(match[0])) found.add(match[0]);
  }
  return [...found].sort();
}
