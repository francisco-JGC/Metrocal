import { createFileRoute, Link } from '@tanstack/react-router';
import { useQuery } from '@tanstack/react-query';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { versionsQuery } from '@/features/methods/api/methods.queries';
import { VERSION_STATUS } from '@/features/methods/api/status';

export const Route = createFileRoute('/methods/$code')({
  loader: ({ context, params }) => context.queryClient.ensureQueryData(versionsQuery(params.code)),
  component: MethodVersionsPage,
});

function MethodVersionsPage() {
  const { code } = Route.useParams();
  const { data, isPending, isError } = useQuery(versionsQuery(code));

  if (isPending) return <p className="text-muted-foreground text-sm">Cargando versiones…</p>;
  if (isError) {
    return (
      <p role="alert" className="text-destructive text-sm">
        No fue posible cargar las versiones de {code}.
      </p>
    );
  }

  return (
    <div className="space-y-4">
      <header>
        <Link to="/methods" className="text-muted-foreground text-xs hover:underline">
          ← Métodos
        </Link>
        <h1 className="text-lg font-semibold">{code}</h1>
        <p className="text-muted-foreground text-sm">
          Una versión aprobada es inmutable: para cambiarla se crea una versión nueva.
        </p>
      </header>

      {data.items.length === 0 ? (
        <p className="text-muted-foreground text-sm">Este método no tiene versiones todavía.</p>
      ) : (
        <ul className="space-y-3">
          {data.items.map((version) => {
            const status = VERSION_STATUS[version.status];
            return (
              <li key={version.id}>
                <Link to="/versions/$id" params={{ id: version.id }} className="block">
                  <Card className="hover:border-primary/50 transition-colors">
                    <CardHeader>
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <CardTitle>{version.label}</CardTitle>
                          <CardDescription>
                            Actualizada el {new Date(version.updated_at).toLocaleString('es-MX')}
                          </CardDescription>
                        </div>
                        <Badge variant={status.variant}>{status.label}</Badge>
                      </div>
                    </CardHeader>
                    {version.notes ? (
                      <CardContent>
                        <p className="text-muted-foreground text-sm">{version.notes}</p>
                      </CardContent>
                    ) : null}
                  </Card>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
