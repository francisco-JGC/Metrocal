import { createFileRoute, Link } from '@tanstack/react-router';
import { useQuery } from '@tanstack/react-query';
import { ClipboardList, FileBadge, ScrollText, Settings } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { SystemStatus } from '@/features/health/components/system-status';
import { methodsQuery, sessionsQuery } from '@/features/methods/api/methods.queries';
import { clientsQuery } from '@/features/clients/api/clients.queries';
import { useSession } from '@/features/auth/hooks/use-session';

export const Route = createFileRoute('/')({
  component: HomePage,
});

/** Panel de inicio: accesos por rol y estado de la plataforma. */
function HomePage() {
  const session = useSession();
  const methods = useQuery(methodsQuery);
  const sessions = useQuery(sessionsQuery).data?.items ?? [];
  const clients = useQuery(clientsQuery).data?.items ?? [];
  const items = methods.data?.items ?? [];

  const byStatus = (statuses: string[]) =>
    sessions.filter((item) => statuses.includes(item.status)).length;
  const kpis = [
    { label: 'Calibraciones en curso', value: byStatus(['draft', 'captured']), to: '/calibrations' },
    { label: 'Calculadas (por revisar)', value: byStatus(['calculated', 'in_review']), to: '/certificates' },
    { label: 'Revisadas', value: byStatus(['approved']), to: '/certificates' },
    { label: 'Clientes activos', value: clients.filter((client) => client.active).length, to: '/clients' },
  ] as const;

  const actions = [
    {
      to: '/calibrations',
      icon: ClipboardList,
      title: 'Calibraciones',
      description: 'Empezar una calibración y seguir las que están en curso.',
      show: session.canOperate,
    },
    {
      to: '/certificates',
      icon: FileBadge,
      title: 'Certificados',
      description: 'Previsualizar, revisar y descargar los certificados (borrador).',
      show: true,
    },
    {
      to: '/audit',
      icon: ScrollText,
      title: 'Auditoría',
      description: 'Cada acción con su usuario, antes y después.',
      show: true,
    },
    {
      to: '/settings',
      icon: Settings,
      title: 'Configuración',
      description: 'Métodos de cálculo, plantillas y estado del sistema.',
      show: session.canConfigure,
    },
  ] as const;

  return (
    <div className="space-y-5">
      <header className="space-y-1">
        <h1 className="text-lg font-semibold">
          Hola, {session.user?.display_name || session.user?.email}
        </h1>
        <p className="text-muted-foreground text-sm">
          Plataforma de gestión metrológica. Ningún método está validado ni aprobado:
          todos los resultados y certificados son borradores.
        </p>
      </header>

      {/* Indicadores del día: cada tarjeta lleva a su sección. */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {kpis.map((kpi) => (
          <Link
            key={kpi.label}
            to={kpi.to}
            className="border-border hover:bg-accent/40 block rounded-lg border p-4"
          >
            <p className="text-2xl font-semibold tabular-nums">{kpi.value}</p>
            <p className="text-muted-foreground text-xs">{kpi.label}</p>
          </Link>
        ))}
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {actions
          .filter((action) => action.show)
          .map((action) => (
            <Link
              key={action.title}
              to={action.to}
              className="border-border hover:bg-accent/50 block rounded-lg border p-4"
            >
              <action.icon aria-hidden className="text-muted-foreground mb-2 size-5" />
              <p className="text-sm font-medium">{action.title}</p>
              <p className="text-muted-foreground mt-1 text-xs">{action.description}</p>
            </Link>
          ))}
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Métodos de cálculo configurados</CardTitle>
            <CardDescription>
              {methods.isPending ? 'Cargando…' : `${items.length} métodos configurados.`}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <ul className="space-y-1 text-sm">
              {items.slice(0, 6).map((method) => (
                <li key={method.code}>
                  <Link
                    to="/methods/$code"
                    params={{ code: method.code }}
                    className="hover:underline"
                  >
                    <span className="font-mono text-xs">{method.code}</span>{' '}
                    <span className="text-muted-foreground">— {method.name}</span>
                  </Link>
                </li>
              ))}
              {items.length > 6 ? (
                <li>
                  <Link to="/methods" className="text-muted-foreground text-xs hover:underline">
                    … y {items.length - 6} más
                  </Link>
                </li>
              ) : null}
            </ul>
          </CardContent>
        </Card>
        <SystemStatus />
      </div>

      <p className="text-sm">
        <Badge variant="destructive">BORRADOR</Badge>{' '}
        <span className="text-muted-foreground">
          Esta instalación no emite certificados oficiales: la validación y aprobación
          corresponden a Metrocal.
        </span>
      </p>
    </div>
  );
}
