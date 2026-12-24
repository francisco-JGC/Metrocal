import { useEffect, type ReactNode } from 'react';
import { Link } from '@tanstack/react-router';
import {
  Activity,
  ClipboardList,
  FileBadge,
  Gauge,
  ScrollText,
  Settings,
  UserRound,
  Scale,
  Users,
} from 'lucide-react';
import { Toaster } from 'sonner';
import { startOutboxSync } from '@/offline/sync';
import { ConnectivityBanner } from '@/features/offline/components/connectivity-banner';
import { SessionBadge } from '@/features/auth/components/session-badge';
import { useSession } from '@/features/auth/hooks/use-session';
import { t } from '@/i18n/es';

/** Entrada de navegación con su grupo (estilo de la web de referencia). */
interface NavigationItem {
  to: string;
  label: string;
  icon: typeof Gauge;
  adminOnly?: boolean;
}

/** El trabajo diario primero; lo transversal y lo técnico, aparte. */
const ORGANIZATION: NavigationItem[] = [
  { to: '/', label: 'Panel de control', icon: Gauge },
  { to: '/calibrations', label: 'Calibraciones', icon: ClipboardList },
  { to: '/certificates', label: 'Certificados', icon: FileBadge },
  { to: '/clients', label: 'Clientes', icon: UserRound },
  { to: '/users', label: 'Usuarios', icon: Users, adminOnly: true },
];

const OVERVIEW: NavigationItem[] = [
  { to: '/patterns', label: 'Patrones', icon: Scale },
  { to: '/audit', label: 'Auditoría', icon: ScrollText },
  { to: '/settings', label: 'Configuración', icon: Settings },
];

function NavGroup({ title, items }: { title: string; items: NavigationItem[] }) {
  const session = useSession();
  const visible = items.filter((item) => !item.adminOnly || session.canAdmin);
  if (visible.length === 0) return null;
  return (
    <div>
      <p className="text-muted-foreground px-3 pb-1 text-[11px] font-medium tracking-wide uppercase">
        {title}
      </p>
      <ul className="space-y-0.5">
        {visible.map((item) => (
          <li key={item.to}>
            <Link
              to={item.to}
              className="text-muted-foreground hover:bg-accent hover:text-accent-foreground flex items-center gap-2.5 rounded-md px-3 py-2 text-sm"
              activeProps={{ className: 'bg-accent text-accent-foreground font-medium' }}
              activeOptions={{ exact: item.to === '/' }}
            >
              <item.icon aria-hidden className="size-4" />
              {item.label}
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

/**
 * Contenedor principal estilo panel: barra lateral fija con la navegación
 * agrupada por proceso (como la web de referencia del laboratorio) y la
 * identidad de la sesión al pie. En pantallas pequeñas la navegación es una
 * barra inferior.
 */
export function AppShell({ children }: { children: ReactNode }) {
  // La cola de sincronización corre siempre: lo capturado sin conexión
  // llega al servidor en cuanto la hay (el banner muestra lo pendiente).
  useEffect(() => startOutboxSync(), []);
  const session = useSession();

  const mobileItems = [...ORGANIZATION.filter((item) => !item.adminOnly).slice(0, 4), OVERVIEW[1]!];

  return (
    <div className="bg-background flex min-h-dvh">
      <Toaster richColors closeButton position="top-right" />
      <a
        href="#contenido"
        className="bg-primary text-primary-foreground sr-only focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:z-50 focus:rounded-md focus:px-3 focus:py-2"
      >
        {t.app.skipToContent}
      </a>

      {/* Barra lateral (escritorio) */}
      <aside className="border-border bg-card sticky top-0 hidden h-dvh w-60 shrink-0 flex-col border-r lg:flex print:hidden">
        <div className="px-4 py-4">
          <p className="text-base font-semibold tracking-tight">{t.app.name}</p>
          <p className="text-muted-foreground text-xs">{t.app.tagline}</p>
        </div>
        <nav aria-label="Principal" className="flex-1 space-y-4 overflow-y-auto px-2">
          <NavGroup title="organización" items={ORGANIZATION} />
          <NavGroup title="descripción general" items={OVERVIEW} />
        </nav>
        <div className="border-border border-t px-4 py-3">
          <SessionBadge />
          <ConnectivityBanner className="text-muted-foreground mt-2" />
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        {/* Encabezado */}
        <header className="border-border bg-card sticky top-0 z-30 border-b print:hidden">
          <div className="flex items-center justify-between gap-2 px-4 py-3">
            <div className="lg:hidden">
              <span className="text-base font-semibold tracking-tight">{t.app.name}</span>
            </div>
            <p className="text-muted-foreground hidden text-sm lg:block">
              Bienvenido, {session.user?.display_name || session.user?.email || '…'}
            </p>
            <div className="flex items-center gap-3 lg:hidden">
              <SessionBadge />
              <ConnectivityBanner className="text-muted-foreground" />
            </div>
            <Activity aria-hidden className="text-muted-foreground hidden size-4 lg:block" />
          </div>
        </header>

        <main id="contenido" className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 pb-24 lg:pb-6">
          {children}
        </main>
      </div>

      {/* Barra inferior (móvil) */}
      <nav
        aria-label="Principal"
        className="border-border bg-card fixed inset-x-0 bottom-0 z-30 border-t lg:hidden print:hidden"
      >
        <ul className="flex items-stretch justify-around">
          {mobileItems.map((item) => (
            <li key={item.to} className="flex-1">
              <Link
                to={item.to}
                className="text-muted-foreground flex min-h-14 flex-col items-center justify-center gap-1 text-[11px]"
                activeProps={{ className: 'text-primary font-medium' }}
                activeOptions={{ exact: item.to === '/' }}
              >
                <item.icon aria-hidden className="size-5" />
                {item.label}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
    </div>
  );
}
