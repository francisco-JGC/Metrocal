import { createFileRoute, Link } from '@tanstack/react-router';
import { useQuery } from '@tanstack/react-query';
import {
  ClipboardList,
  FileBadge,
  FileCheck2,
  ScrollText,
  Settings,
  UserRound,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { SystemStatus } from '@/features/health/components/system-status';
import { methodsQuery, sessionsQuery } from '@/features/methods/api/methods.queries';
import { clientsQuery } from '@/features/clients/api/clients.queries';
import { useSession } from '@/features/auth/hooks/use-session';
import { SESSION_STATUS } from './calibrations';

export const Route = createFileRoute('/')({
  component: HomePage,
});

/** Panel de control: indicadores del día enlazados a su sección. */
function HomePage() {
  const session = useSession();
  const methods = useQuery(methodsQuery);
  const sessionsData = useQuery(sessionsQuery);
  const sessions = sessionsData.data?.items ?? [];
  const clients = useQuery(clientsQuery).data?.items ?? [];
  const items = methods.data?.items ?? [];

  const byStatus = (statuses: string[]) =>
    sessions.filter((item) => statuses.includes(item.status)).length;

  const kpis = [
    {
      label: 'Calibraciones en curso',
      value: byStatus(['draft', 'captured']),
      to: '/calibrations',
      icon: ClipboardList,
      tone: 'text-blue-700 bg-blue-500/10 dark:text-blue-300',
    },
    {
      label: 'Calculadas (por revisar)',
      value: byStatus(['calculated', 'in_review']),
      to: '/certificates',
      icon: FileBadge,
      tone: 'text-amber-700 bg-amber-500/10 dark:text-amber-300',
    },
    {
      label: 'Revisadas',
      value: byStatus(['approved']),
      to: '/certificates',
      icon: FileCheck2,
      tone: 'text-green-700 bg-green-500/10 dark:text-green-300',
    },
    {
      label: 'Clientes activos',
      value: clients.filter((client) => client.active).length,
      to: '/clients',
      icon: UserRound,
      tone: 'text-violet-700 bg-violet-500/10 dark:text-violet-300',
    },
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

  const recent = sessions.slice(0, 5);

  return (
    <div className="animate-in fade-in slide-in-from-bottom-2 space-y-6 duration-300">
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
        {sessionsData.isPending
          ? [1, 2, 3, 4].map((card) => <Skeleton key={card} className="h-24 w-full" />)
          : kpis.map((kpi, index) => (
              <Link
                key={kpi.label}
                to={kpi.to}
                style={{ animationDelay: `${index * 60}ms` }}
                className="group border-border bg-card animate-in fade-in slide-in-from-bottom-1 fill-mode-both block rounded-lg border p-4 transition-all duration-300 hover:-translate-y-0.5 hover:shadow-md"
              >
                <div className="flex items-start justify-between">
                  <div>
                    <p className="text-3xl font-semibold tabular-nums">{kpi.value}</p>
                    <p className="text-muted-foreground mt-1 text-xs">{kpi.label}</p>
                  </div>
                  <span className={`rounded-md p-2 ${kpi.tone}`}>
                    <kpi.icon aria-hidden className="size-4" />
                  </span>
                </div>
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
              className="border-border hover:bg-accent/50 block rounded-lg border p-4 transition-colors"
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
            <CardTitle>Actividad reciente</CardTitle>
            <CardDescription>
              {recent.length === 0
                ? 'Aún no hay calibraciones registradas.'
                : 'Las últimas calibraciones y su estado.'}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <ul className="divide-border divide-y">
              {recent.map((item) => {
                const status = SESSION_STATUS[item.status] ?? {
                  label: item.status,
                  variant: 'outline' as const,
                };
                return (
                  <li key={item.id} className="flex items-center gap-3 py-2 text-sm">
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-medium">{item.reference}</p>
                      <p className="text-muted-foreground truncate text-xs">
                        {item.client_name || 'sin cliente'} ·{' '}
                        {new Date(item.created_at).toLocaleDateString('es-NI')}
                      </p>
                    </div>
                    <Badge variant={status.variant}>{status.label}</Badge>
                    <Link
                      to="/certificates"
                      search={{ session: item.id }}
                      className="text-primary text-xs hover:underline"
                    >
                      ver
                    </Link>
                  </li>
                );
              })}
            </ul>
          </CardContent>
        </Card>
        <div className="space-y-4">
          <SystemStatus />
          <Card>
            <CardHeader>
              <CardTitle>Métodos de cálculo configurados</CardTitle>
              <CardDescription>
                {methods.isPending ? 'Cargando…' : `${items.length} métodos configurados.`}
              </CardDescription>
            </CardHeader>
            <CardContent>
              <ul className="space-y-1 text-sm">
                {items.slice(0, 4).map((method) => (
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
                {items.length > 4 ? (
                  <li>
                    <Link to="/methods" className="text-muted-foreground text-xs hover:underline">
                      … y {items.length - 4} más
                    </Link>
                  </li>
                ) : null}
              </ul>
            </CardContent>
          </Card>
        </div>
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
