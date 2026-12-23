import { createRootRouteWithContext, Outlet } from '@tanstack/react-router';
import type { RouterContext } from '@/app/router';
import { AppShell } from '@/components/layout/app-shell';
import { LoginForm } from '@/features/auth/components/login-form';
import { useSession } from '@/features/auth/hooks/use-session';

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

/**
 * Raíz con guardia de sesión: sin identidad no se muestra nada de la
 * plataforma, solo el inicio de sesión. La autorización por rol la aplica el
 * backend; la interfaz además oculta acciones no permitidas.
 */
function RootLayout() {
  const session = useSession();

  if (session.loading) {
    return (
      <AppShell>
        <p className="text-muted-foreground text-sm">Verificando sesión…</p>
      </AppShell>
    );
  }
  if (!session.user) {
    return (
      <AppShell>
        <LoginForm />
      </AppShell>
    );
  }
  return (
    <AppShell>
      <Outlet />
    </AppShell>
  );
}
