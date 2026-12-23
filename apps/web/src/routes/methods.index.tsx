import { createFileRoute, Link } from '@tanstack/react-router';
import { useQuery } from '@tanstack/react-query';
import { FlaskConical } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { methodsQuery } from '@/features/methods/api/methods.queries';

export const Route = createFileRoute('/methods/')({
  loader: ({ context }) => context.queryClient.ensureQueryData(methodsQuery),
  component: MethodCatalogPage,
});

function MethodCatalogPage() {
  const { data, isPending, isError, error } = useQuery(methodsQuery);

  if (isPending) return <p className="text-muted-foreground text-sm">Cargando métodos…</p>;
  if (isError) {
    return (
      <p role="alert" className="text-destructive text-sm">
        No fue posible cargar los métodos. {error instanceof Error ? error.message : ''}
      </p>
    );
  }

  return (
    <div className="space-y-4">
      <header>
        <h1 className="text-lg font-semibold">Métodos de calibración</h1>
        <p className="text-muted-foreground text-sm">
          Cada método es una configuración versionada. Ningún método está aprobado todavía.
        </p>
      </header>

      {data.items.length === 0 ? (
        <Card>
          <CardContent className="pt-5">
            <p className="text-muted-foreground text-sm">No hay métodos registrados.</p>
          </CardContent>
        </Card>
      ) : (
        <ul className="grid gap-3 md:grid-cols-2">
          {data.items.map((method) => (
            <li key={method.id}>
              <Link to="/methods/$code" params={{ code: method.code }} className="block">
                <Card className="hover:border-primary/50 transition-colors">
                  <CardHeader>
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <CardTitle className="flex items-center gap-2">
                          <FlaskConical aria-hidden className="size-4" />
                          {method.code}
                        </CardTitle>
                        <CardDescription>{method.name}</CardDescription>
                      </div>
                      <Badge variant="outline">método</Badge>
                    </div>
                  </CardHeader>
                  {method.description ? (
                    <CardContent>
                      <p className="text-muted-foreground text-sm">{method.description}</p>
                    </CardContent>
                  ) : null}
                </Card>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
