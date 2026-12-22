import { createRootRouteWithContext, Outlet } from '@tanstack/react-router';
import type { RouterContext } from '@/app/router';
import { AppShell } from '@/components/layout/app-shell';

export const Route = createRootRouteWithContext<RouterContext>()({
  component: RootLayout,
  notFoundComponent: () => (
    <AppShell>
      <h1 className="text-lg font-semibold">Página no encontrada</h1>
      <p className="text-muted-foreground mt-2 text-sm">
        La ruta solicitada no existe en esta versión de la plataforma.
      </p>
    </AppShell>
  ),
});

function RootLayout() {
  return (
    <AppShell>
      <Outlet />
    </AppShell>
  );
}
