import { useQuery } from '@tanstack/react-query';
import { sessionQuery, type SessionUser } from '../api/auth.queries';

/** Sesión actual y permisos derivados del rol. */
export function useSession() {
  const query = useQuery(sessionQuery);
  const user: SessionUser | null = query.data ?? null;
  return {
    user,
    loading: query.isPending,
    /** Puede editar métodos: configurar variables, bloques y tablas. */
    canConfigure: user?.role === 'admin' || user?.role === 'metrologo',
    /** Puede capturar y ejecutar calibraciones. */
    canOperate: user !== null && user.role !== 'auditor',
    /** Puede administrar cuentas. */
    canAdmin: user?.role === 'admin',
  };
}
