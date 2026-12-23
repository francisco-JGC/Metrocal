import { useEffect, type ReactNode } from 'react';
import { startOutboxSync } from '@/offline/sync';
import { Link } from '@tanstack/react-router';
import { ClipboardList, FileBadge, Gauge, ScrollText, Settings } from 'lucide-react';
import { ConnectivityBanner } from '@/features/offline/components/connectivity-banner';
import { SessionBadge } from '@/features/auth/components/session-badge';
import { t } from '@/i18n/es';

// Navegación por proceso de negocio: el trabajo diario primero; lo técnico
// (métodos, plantillas, estado) vive dentro de Configuración.
const navigation = [
  { to: '/', label: t.nav.home, icon: Gauge },
  { to: '/calibrations', label: 'Calibraciones', icon: ClipboardList },
  { to: '/certificates', label: 'Certificados', icon: FileBadge },
  { to: '/audit', label: 'Auditoría', icon: ScrollText },
  { to: '/settings', label: 'Configuración', icon: Settings },
] as const;

/**
 * Contenedor principal. Mobile first: la navegacion es una barra inferior en
 * pantallas pequenas y una barra superior a partir de `sm`.
 */
export function AppShell({ children }: { children: ReactNode }) {
  // La cola de sincronización corre siempre: lo capturado sin conexión
  // llega al servidor en cuanto la hay (el banner muestra lo pendiente).
  useEffect(() => startOutboxSync(), []);
  return (
    <div className="bg-background flex min-h-dvh flex-col">
      <a
        href="#contenido"
        className="bg-primary text-primary-foreground sr-only focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:z-50 focus:rounded-md focus:px-3 focus:py-2"
      >
        {t.app.skipToContent}
      </a>

      <header className="border-border bg-card sticky top-0 z-30 border-b">
        <div className="mx-auto flex w-full max-w-6xl flex-wrap items-center justify-between gap-2 px-4 py-3">
          <div className="flex items-baseline gap-2">
            <span className="text-base font-semibold tracking-tight">{t.app.name}</span>
            <span className="text-muted-foreground hidden text-xs sm:inline">{t.app.tagline}</span>
          </div>
          <nav aria-label="Principal" className="hidden sm:block">
            <ul className="flex items-center gap-1">
              {navigation.map((item) => (
                <li key={item.to}>
                  <Link
                    to={item.to}
                    className="hover:bg-accent hover:text-accent-foreground inline-flex h-9 items-center gap-2 rounded-md px-3 text-sm"
                    activeProps={{ className: 'bg-accent text-accent-foreground font-medium' }}
                    activeOptions={{ exact: item.to === '/' }}
                  >
                    <item.icon aria-hidden className="size-4" />
                    {item.label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
          <div className="flex items-center gap-3">
            <SessionBadge />
            <ConnectivityBanner className="text-muted-foreground w-full sm:w-auto" />
          </div>
        </div>
      </header>

      <main id="contenido" className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 pb-24 sm:pb-6">
        {children}
      </main>

      <nav
        aria-label="Principal"
        className="border-border bg-card fixed inset-x-0 bottom-0 z-30 border-t sm:hidden"
      >
        <ul className="flex items-stretch justify-around">
          {navigation.map((item) => (
            <li key={item.to} className="flex-1">
              <Link
                to={item.to}
                className="text-muted-foreground flex min-h-14 flex-col items-center justify-center gap-1 text-xs"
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
