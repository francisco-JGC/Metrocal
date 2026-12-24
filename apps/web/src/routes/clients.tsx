import { useState } from 'react';
import { createFileRoute } from '@tanstack/react-router';
import { useQuery } from '@tanstack/react-query';
import { Pencil, Plus, Search, UserRound } from 'lucide-react';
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
  clientsQuery,
  useCreateClient,
  useSetClientStatus,
  useUpdateClient,
  type Client,
  type ClientBody,
} from '@/features/clients/api/clients.queries';
import { useSession } from '@/features/auth/hooks/use-session';
import { savingToast } from '@/lib/feedback';

export const Route = createFileRoute('/clients')({
  component: ClientsPage,
});

const EMPTY: ClientBody = { company_name: '', contact_name: '', email: '', phone: '', address: '' };

const FIELDS: Array<[keyof ClientBody, string]> = [
  ['company_name', 'Empresa'],
  ['contact_name', 'Contacto'],
  ['email', 'Correo electrónico'],
  ['phone', 'Teléfono'],
  ['address', 'Dirección'],
];

/**
 * Registros de clientes: el catálogo del solicitante. Un cliente jamás se
 * borra (las calibraciones lo referencian): se inhabilita. Alta y edición en
 * modal; toda acción queda auditada con su antes y su después.
 */
function ClientsPage() {
  const session = useSession();
  const clients = useQuery(clientsQuery);
  const [search, setSearch] = useState('');
  const canWrite = session.canConfigure;

  const items = clients.data?.items ?? [];
  const visible = items.filter((client) =>
    client.company_name.toLowerCase().includes(search.trim().toLowerCase()),
  );

  return (
    <div className="animate-in fade-in slide-in-from-bottom-2 space-y-5 duration-300">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div className="space-y-1">
          <h1 className="text-lg font-semibold">Registros de clientes</h1>
          <p className="text-muted-foreground text-sm">
            El catálogo del solicitante: alimenta la identificación de las calibraciones y
            del certificado.
          </p>
        </div>
        {canWrite ? <ClientDialog mode="create" /> : null}
      </header>

      <Card>
        <CardContent className="space-y-3 pt-6">
          <div className="relative max-w-sm">
            <Search aria-hidden className="text-muted-foreground absolute top-2.5 left-3 size-4" />
            <Input
              aria-label="Buscar por nombre de empresa"
              placeholder="Buscar por nombre de empresa"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              className="pl-9"
            />
          </div>

          {clients.isPending ? (
            <div className="space-y-2">
              {[1, 2, 3].map((row) => (
                <Skeleton key={row} className="h-12 w-full" />
              ))}
            </div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Empresa</TableHead>
                  <TableHead>Contacto</TableHead>
                  <TableHead>Dirección</TableHead>
                  <TableHead>Estado</TableHead>
                  <TableHead>
                    <span className="sr-only">Acciones</span>
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {visible.map((client) => (
                  <TableRow key={client.id}>
                    <TableCell>
                      <p className="font-medium">{client.company_name}</p>
                      <p className="text-muted-foreground text-xs">
                        desde {new Date(client.created_at).toLocaleDateString('es-NI')}
                      </p>
                    </TableCell>
                    <TableCell className="text-muted-foreground">
                      {[client.contact_name, client.email, client.phone]
                        .filter(Boolean)
                        .join(' · ') || '—'}
                    </TableCell>
                    <TableCell className="text-muted-foreground max-w-56 truncate">
                      {client.address || '—'}
                    </TableCell>
                    <TableCell>
                      <Badge variant={client.active ? 'success' : 'destructive'}>
                        {client.active ? 'Habilitado' : 'Inhabilitado'}
                      </Badge>
                    </TableCell>
                    <TableCell>
                      {canWrite ? (
                        <div className="flex justify-end gap-1.5">
                          <ClientDialog mode="edit" client={client} />
                          <ToggleClientStatus client={client} />
                        </div>
                      ) : null}
                    </TableCell>
                  </TableRow>
                ))}
                {visible.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={5} className="text-muted-foreground py-10 text-center">
                      <UserRound aria-hidden className="mx-auto mb-2 size-8 opacity-40" />
                      {items.length === 0
                        ? 'Aún no hay clientes registrados. Cree el primero con «Nuevo cliente».'
                        : 'Ningún cliente coincide con la búsqueda.'}
                    </TableCell>
                  </TableRow>
                ) : null}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

/** Alta y edición de clientes en modal, con el mismo formulario. */
function ClientDialog({ mode, client }: { mode: 'create' | 'edit'; client?: Client }) {
  const create = useCreateClient();
  const update = useUpdateClient();
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<ClientBody>(EMPTY);

  const openWith = (value: boolean) => {
    setOpen(value);
    if (value) {
      setDraft(
        client
          ? {
              company_name: client.company_name,
              contact_name: client.contact_name,
              email: client.email,
              phone: client.phone,
              address: client.address,
            }
          : EMPTY,
      );
    }
  };

  const save = () => {
    const feedback = savingToast();
    const done = {
      onSuccess: () => {
        feedback.success(mode === 'create' ? 'Cliente creado.' : 'Cliente actualizado.');
        setOpen(false);
      },
      onError: (error: unknown) => feedback.error(error),
    };
    if (mode === 'edit' && client) {
      update.mutate({ id: client.id, ...draft }, done);
    } else {
      create.mutate(draft, done);
    }
  };

  return (
    <Dialog open={open} onOpenChange={openWith}>
      <DialogTrigger asChild>
        {mode === 'create' ? (
          <Button size="sm">
            <Plus aria-hidden /> Nuevo cliente
          </Button>
        ) : (
          <Button size="sm" variant="outline" aria-label={`Modificar ${client?.company_name}`}>
            <Pencil aria-hidden /> Modificar
          </Button>
        )}
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{mode === 'create' ? 'Nuevo cliente' : 'Modificar cliente'}</DialogTitle>
          <DialogDescription>
            {mode === 'create'
              ? 'Los datos alimentan la identificación del certificado.'
              : 'El cambio queda en la bitácora con su antes y su después.'}
          </DialogDescription>
        </DialogHeader>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {FIELDS.map(([key, label]) => (
            <div key={key} className={key === 'address' ? 'space-y-1.5 sm:col-span-2' : 'space-y-1.5'}>
              <Label htmlFor={`cli-${key}`}>{label}</Label>
              <Input
                id={`cli-${key}`}
                value={draft[key]}
                onChange={(event) => setDraft({ ...draft, [key]: event.target.value })}
              />
            </div>
          ))}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>
            Cancelar
          </Button>
          <Button
            onClick={save}
            disabled={create.isPending || update.isPending || !draft.company_name.trim()}
          >
            {mode === 'create' ? 'Crear cliente' : 'Guardar cambios'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Habilitar/inhabilitar con confirmación que explica la consecuencia. */
function ToggleClientStatus({ client }: { client: Client }) {
  const setStatus = useSetClientStatus();
  const run = () => {
    const feedback = savingToast(client.active ? 'Inhabilitando…' : 'Habilitando…');
    setStatus.mutate(
      { id: client.id, active: !client.active },
      {
        onSuccess: () =>
          feedback.success(client.active ? 'Cliente inhabilitado.' : 'Cliente habilitado.'),
        onError: (error) => feedback.error(error),
      },
    );
  };
  if (!client.active) {
    return (
      <Button size="sm" variant="ghost" onClick={run} disabled={setStatus.isPending}>
        Habilitar
      </Button>
    );
  }
  return (
    <AlertDialog>
      <AlertDialogTrigger asChild>
        <Button size="sm" variant="ghost" disabled={setStatus.isPending}>
          Inhabilitar
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogTitle>¿Inhabilitar a {client.company_name}?</AlertDialogTitle>
        <AlertDialogDescription>
          El cliente dejará de ofrecerse en las calibraciones nuevas; las calibraciones y
          certificados existentes no cambian. No se borra nada y podrá habilitarlo de nuevo.
        </AlertDialogDescription>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancelar</AlertDialogCancel>
          <AlertDialogAction variant="destructive" onClick={run}>
            Inhabilitar
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
