import { LogOut } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useLogout } from '../api/auth.queries';
import { useSession } from '../hooks/use-session';

/** Identidad visible y cierre de sesión, para la cabecera. */
export function SessionBadge() {
  const { user } = useSession();
  const logout = useLogout();
  if (!user) return null;
  return (
    <div className="flex items-center gap-2 text-xs">
      <span className="text-muted-foreground">
        {user.display_name || user.email} · {user.role}
      </span>
      <Button
        size="sm"
        variant="ghost"
        aria-label="Cerrar sesión"
        onClick={() => logout.mutate()}
        disabled={logout.isPending}
      >
        <LogOut aria-hidden className="size-4" />
      </Button>
    </div>
  );
}
