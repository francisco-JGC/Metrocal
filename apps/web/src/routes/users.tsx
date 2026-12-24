import { useState } from 'react';
import { createFileRoute } from '@tanstack/react-router';
import { useQuery } from '@tanstack/react-query';
import { KeyRound, Plus } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import {
  useCreateUser,
  useResetUserPassword,
  useSetUserRole,
  useSetUserStatus,
  usersQuery,
} from '@/features/auth/api/users.queries';
import { useSession } from '@/features/auth/hooks/use-session';

export const Route = createFileRoute('/users')({
  component: UsersPage,
});

const ROLES = [
  { value: 'admin', label: 'Administrador' },
  { value: 'metrologo', label: 'Metrólogo' },
  { value: 'tecnico', label: 'Técnico' },
  { value: 'auditor', label: 'Auditor' },
] as const;

/**
 * Usuarios de la plataforma (solo administración). Las salvaguardas viven en
 * el servidor: nadie se desactiva a sí mismo, nadie cambia su propio rol y
 * siempre queda al menos un administrador activo. Cambiar la contraseña o
 * desactivar una cuenta invalida sus sesiones vigentes. Todo queda auditado.
 */
function UsersPage() {
  const session = useSession();
  const users = useQuery({ ...usersQuery, enabled: session.canAdmin }).data?.items ?? [];
  const create = useCreateUser();
  const setStatus = useSetUserStatus();
  const setRole = useSetUserRole();
  const resetPassword = useResetUserPassword();
  const [draft, setDraft] = useState({ email: '', display_name: '', password: '', role: 'tecnico' });
  const [resetFor, setResetFor] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [notice, setNotice] = useState('');

  if (!session.canAdmin) {
    return (
      <p className="text-muted-foreground text-sm">
        La gestión de usuarios corresponde a la administración.
      </p>
    );
  }

  const act = (message: string) => ({
    onSuccess: () => setNotice(message),
    onError: (error: unknown) => setNotice(String(error)),
  });

  return (
    <div className="space-y-5">
      <header className="space-y-1">
        <h1 className="text-lg font-semibold">Usuarios</h1>
        <p className="text-muted-foreground text-sm">
          Cuentas y roles de la plataforma. Cada acción queda en la bitácora; desactivar una
          cuenta o cambiar su contraseña corta sus sesiones vigentes.
        </p>
      </header>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Nueva cuenta</CardTitle>
          <CardDescription>La contraseña debe tener al menos 10 caracteres.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="space-y-1.5">
              <Label htmlFor="usr-email">Correo electrónico</Label>
              <Input
                id="usr-email"
                type="email"
                value={draft.email}
                onChange={(event) => setDraft({ ...draft, email: event.target.value })}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="usr-name">Nombre</Label>
              <Input
                id="usr-name"
                value={draft.display_name}
                onChange={(event) => setDraft({ ...draft, display_name: event.target.value })}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="usr-password">Contraseña inicial</Label>
              <Input
                id="usr-password"
                type="password"
                autoComplete="new-password"
                value={draft.password}
                onChange={(event) => setDraft({ ...draft, password: event.target.value })}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="usr-role">Rol</Label>
              <select
                id="usr-role"
                className="border-input bg-background h-10 w-full rounded-md border px-3 text-sm"
                value={draft.role}
                onChange={(event) => setDraft({ ...draft, role: event.target.value })}
              >
                {ROLES.map((role) => (
                  <option key={role.value} value={role.value}>
                    {role.label}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <Button
            size="sm"
            onClick={() =>
              create.mutate(draft, {
                ...act('Cuenta creada.'),
                onSuccess: () => {
                  setNotice('Cuenta creada.');
                  setDraft({ email: '', display_name: '', password: '', role: 'tecnico' });
                },
              })
            }
            disabled={create.isPending || !draft.email || draft.password.length < 10}
          >
            <Plus aria-hidden /> Crear cuenta
          </Button>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Cuentas</CardTitle>
          {notice ? <CardDescription>{notice}</CardDescription> : null}
        </CardHeader>
        <CardContent>
          <ul className="divide-border divide-y">
            {users.map((user) => (
              <li key={user.id} className="flex flex-wrap items-center gap-3 py-2 text-sm">
                <div className="min-w-48 flex-1">
                  <p className="font-medium">{user.display_name || user.email}</p>
                  <p className="text-muted-foreground text-xs">{user.email}</p>
                </div>
                <select
                  aria-label={`rol de ${user.email}`}
                  className="border-input bg-background h-9 rounded-md border px-2 text-sm"
                  value={user.role}
                  onChange={(event) =>
                    setRole.mutate({ id: user.id, role: event.target.value }, act('Rol actualizado.'))
                  }
                  disabled={setRole.isPending || user.id === session.user?.id}
                >
                  {ROLES.map((role) => (
                    <option key={role.value} value={role.value}>
                      {role.label}
                    </option>
                  ))}
                </select>
                <Badge variant={user.active ? 'success' : 'destructive'}>
                  {user.active ? 'Activa' : 'Desactivada'}
                </Badge>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() =>
                    setStatus.mutate(
                      { id: user.id, active: !user.active },
                      act(user.active ? 'Cuenta desactivada.' : 'Cuenta activada.'),
                    )
                  }
                  disabled={setStatus.isPending || user.id === session.user?.id}
                >
                  {user.active ? 'Desactivar' : 'Activar'}
                </Button>
                <Button size="sm" variant="outline" onClick={() => setResetFor(user.id)}>
                  <KeyRound aria-hidden /> Contraseña
                </Button>
                {resetFor === user.id ? (
                  <span className="flex items-center gap-2">
                    <Input
                      aria-label={`nueva contraseña de ${user.email}`}
                      type="password"
                      autoComplete="new-password"
                      className="w-44"
                      value={newPassword}
                      onChange={(event) => setNewPassword(event.target.value)}
                    />
                    <Button
                      size="sm"
                      onClick={() =>
                        resetPassword.mutate(
                          { id: user.id, password: newPassword },
                          {
                            ...act('Contraseña restablecida; sus sesiones quedaron invalidadas.'),
                            onSuccess: () => {
                              setNotice('Contraseña restablecida; sus sesiones quedaron invalidadas.');
                              setResetFor('');
                              setNewPassword('');
                            },
                          },
                        )
                      }
                      disabled={resetPassword.isPending || newPassword.length < 10}
                    >
                      Aplicar
                    </Button>
                  </span>
                ) : null}
              </li>
            ))}
          </ul>
        </CardContent>
      </Card>
    </div>
  );
}
