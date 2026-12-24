import { useState } from 'react';
import { createFileRoute } from '@tanstack/react-router';
import { useQuery } from '@tanstack/react-query';
import { KeyRound, Plus, ShieldCheck } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card, CardContent } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/components/ui/alert-dialog';
import { Skeleton } from '@/components/ui/skeleton';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import {
  useCreateUser,
  useResetUserPassword,
  useSetUserRole,
  useSetUserStatus,
  usersQuery,
  type UserAccount,
} from '@/features/auth/api/users.queries';
import { useSession } from '@/features/auth/hooks/use-session';
import { savingToast } from '@/lib/feedback';

export const Route = createFileRoute('/users')({
  component: UsersPage,
});

const ROLES = [
  { value: 'admin', label: 'Administrador' },
  { value: 'metrologo', label: 'Metrólogo' },
  { value: 'tecnico', label: 'Técnico' },
  { value: 'auditor', label: 'Auditor' },
] as const;

/** Iniciales para el avatar (sin imágenes: sobrio y rápido). */
function initialsOf(user: UserAccount): string {
  const source = user.display_name || user.email;
  return source
    .split(/[\s@.]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((piece) => piece[0]!.toUpperCase())
    .join('');
}

/**
 * Usuarios de la plataforma (solo administración). Las salvaguardas viven en
 * el servidor: nadie se desactiva a sí mismo, nadie cambia su propio rol y
 * siempre queda al menos un administrador activo. Cambiar la contraseña o
 * desactivar una cuenta invalida sus sesiones vigentes. Todo queda auditado.
 */
function UsersPage() {
  const session = useSession();
  const users = useQuery({ ...usersQuery, enabled: session.canAdmin });
  const setRole = useSetUserRole();

  if (!session.canAdmin) {
    return (
      <p className="text-muted-foreground text-sm">
        La gestión de usuarios corresponde a la administración.
      </p>
    );
  }

  const changeRole = (user: UserAccount, role: string) => {
    const feedback = savingToast('Actualizando rol…');
    setRole.mutate(
      { id: user.id, role },
      {
        onSuccess: () => feedback.success(`Rol de ${user.email} actualizado.`),
        onError: (error) => feedback.error(error, 'No fue posible cambiar el rol'),
      },
    );
  };

  return (
    <div className="animate-in fade-in slide-in-from-bottom-2 space-y-5 duration-300">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div className="space-y-1">
          <h1 className="text-lg font-semibold">Usuarios</h1>
          <p className="text-muted-foreground text-sm">
            Cuentas y roles. Cada acción queda en la bitácora; desactivar una cuenta o
            cambiar su contraseña corta sus sesiones vigentes.
          </p>
        </div>
        <CreateUserDialog />
      </header>

      <Card>
        <CardContent className="pt-6">
          {users.isPending ? (
            <div className="space-y-2">
              {[1, 2, 3, 4].map((row) => (
                <Skeleton key={row} className="h-12 w-full" />
              ))}
            </div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Cuenta</TableHead>
                  <TableHead>Rol</TableHead>
                  <TableHead>Estado</TableHead>
                  <TableHead>
                    <span className="sr-only">Acciones</span>
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {(users.data?.items ?? []).map((user) => {
                  const self = user.id === session.user?.id;
                  return (
                    <TableRow key={user.id}>
                      <TableCell>
                        <div className="flex items-center gap-3">
                          <span className="bg-primary/10 text-primary flex size-9 shrink-0 items-center justify-center rounded-full text-xs font-semibold">
                            {initialsOf(user)}
                          </span>
                          <div>
                            <p className="font-medium">
                              {user.display_name || user.email}
                              {self ? (
                                <span className="text-muted-foreground text-xs"> (usted)</span>
                              ) : null}
                            </p>
                            <p className="text-muted-foreground text-xs">{user.email}</p>
                          </div>
                        </div>
                      </TableCell>
                      <TableCell>
                        <select
                          aria-label={`rol de ${user.email}`}
                          className="border-input bg-background h-9 rounded-md border px-2 text-sm disabled:opacity-50"
                          value={user.role}
                          onChange={(event) => changeRole(user, event.target.value)}
                          disabled={setRole.isPending || self}
                        >
                          {ROLES.map((role) => (
                            <option key={role.value} value={role.value}>
                              {role.label}
                            </option>
                          ))}
                        </select>
                      </TableCell>
                      <TableCell>
                        <Badge variant={user.active ? 'success' : 'destructive'}>
                          {user.active ? 'Activa' : 'Desactivada'}
                        </Badge>
                      </TableCell>
                      <TableCell>
                        <div className="flex justify-end gap-1.5">
                          <ResetPasswordDialog user={user} />
                          <ToggleUserStatus user={user} self={self} />
                        </div>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

/** Alta de cuenta en modal. */
function CreateUserDialog() {
  const create = useCreateUser();
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState({ email: '', display_name: '', password: '', role: 'tecnico' });

  const save = () => {
    const feedback = savingToast('Creando cuenta…');
    create.mutate(draft, {
      onSuccess: () => {
        feedback.success(`Cuenta ${draft.email} creada.`);
        setOpen(false);
        setDraft({ email: '', display_name: '', password: '', role: 'tecnico' });
      },
      onError: (error) => feedback.error(error, 'No fue posible crear la cuenta'),
    });
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm">
          <Plus aria-hidden /> Nueva cuenta
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Nueva cuenta</DialogTitle>
          <DialogDescription>
            La contraseña inicial debe tener al menos 10 caracteres; la persona puede
            cambiarla después.
          </DialogDescription>
        </DialogHeader>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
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
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>
            Cancelar
          </Button>
          <Button onClick={save} disabled={create.isPending || !draft.email || draft.password.length < 10}>
            Crear cuenta
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Restablecer contraseña en modal; invalida las sesiones de la cuenta. */
function ResetPasswordDialog({ user }: { user: UserAccount }) {
  const reset = useResetUserPassword();
  const [open, setOpen] = useState(false);
  const [password, setPassword] = useState('');

  const save = () => {
    const feedback = savingToast('Restableciendo contraseña…');
    reset.mutate(
      { id: user.id, password },
      {
        onSuccess: () => {
          feedback.success(`Contraseña de ${user.email} restablecida; sus sesiones quedaron invalidadas.`);
          setOpen(false);
          setPassword('');
        },
        onError: (error) => feedback.error(error, 'No fue posible restablecer la contraseña'),
      },
    );
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm" variant="outline" aria-label={`contraseña de ${user.email}`}>
          <KeyRound aria-hidden /> Contraseña
        </Button>
      </DialogTrigger>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Restablecer contraseña</DialogTitle>
          <DialogDescription>
            {user.email}. Al aplicar, todas sus sesiones vigentes quedan invalidadas y
            deberá iniciar sesión con la contraseña nueva.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-1.5">
          <Label htmlFor="usr-new-password">Contraseña nueva (mínimo 10 caracteres)</Label>
          <Input
            id="usr-new-password"
            type="password"
            autoComplete="new-password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
          />
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>
            Cancelar
          </Button>
          <Button onClick={save} disabled={reset.isPending || password.length < 10}>
            <ShieldCheck aria-hidden /> Aplicar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Activar/desactivar con confirmación que explica la consecuencia. */
function ToggleUserStatus({ user, self }: { user: UserAccount; self: boolean }) {
  const setStatus = useSetUserStatus();
  const run = () => {
    const feedback = savingToast(user.active ? 'Desactivando…' : 'Activando…');
    setStatus.mutate(
      { id: user.id, active: !user.active },
      {
        onSuccess: () =>
          feedback.success(user.active ? `Cuenta ${user.email} desactivada.` : `Cuenta ${user.email} activada.`),
        onError: (error) => feedback.error(error, 'No fue posible cambiar el estado'),
      },
    );
  };
  if (!user.active) {
    return (
      <Button size="sm" variant="ghost" onClick={run} disabled={setStatus.isPending || self}>
        Activar
      </Button>
    );
  }
  return (
    <AlertDialog>
      <AlertDialogTrigger asChild>
        <Button size="sm" variant="ghost" disabled={setStatus.isPending || self}>
          Desactivar
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogTitle>¿Desactivar la cuenta de {user.email}?</AlertDialogTitle>
        <AlertDialogDescription>
          La persona pierde el acceso de inmediato (sus sesiones vigentes dejan de valer).
          Nada se borra: su historial y su autoría en la bitácora se conservan, y la cuenta
          puede reactivarse.
        </AlertDialogDescription>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancelar</AlertDialogCancel>
          <AlertDialogAction variant="destructive" onClick={run}>
            Desactivar
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
