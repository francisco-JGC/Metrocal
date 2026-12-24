import { useState } from 'react';
import { createFileRoute } from '@tanstack/react-router';
import { useQuery } from '@tanstack/react-query';
import { Plus, Save } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import {
  clientsQuery,
  useCreateClient,
  useSetClientStatus,
  useUpdateClient,
  type Client,
  type ClientBody,
} from '@/features/clients/api/clients.queries';
import { useSession } from '@/features/auth/hooks/use-session';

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
 * borra (las calibraciones lo referencian): se inhabilita. Toda alta y
 * edición queda auditada con su antes y su después.
 */
function ClientsPage() {
  const session = useSession();
  const clients = useQuery(clientsQuery).data?.items ?? [];
  const create = useCreateClient();
  const update = useUpdateClient();
  const setStatus = useSetClientStatus();
  const [search, setSearch] = useState('');
  const [draft, setDraft] = useState<ClientBody>(EMPTY);
  const [editingId, setEditingId] = useState('');
  const canWrite = session.canConfigure;

  const visible = clients.filter((client) =>
    client.company_name.toLowerCase().includes(search.trim().toLowerCase()),
  );

  const startEdit = (client: Client) => {
    setEditingId(client.id);
    setDraft({
      company_name: client.company_name,
      contact_name: client.contact_name,
      email: client.email,
      phone: client.phone,
      address: client.address,
    });
  };

  const save = () => {
    if (editingId) {
      update.mutate({ id: editingId, ...draft }, { onSuccess: () => cancel() });
    } else {
      create.mutate(draft, { onSuccess: () => cancel() });
    }
  };
  const cancel = () => {
    setEditingId('');
    setDraft(EMPTY);
  };
  const saveError = editingId ? update.error : create.error;

  return (
    <div className="space-y-5">
      <header className="space-y-1">
        <h1 className="text-lg font-semibold">Registros de clientes</h1>
        <p className="text-muted-foreground text-sm">
          El catálogo del solicitante: alimenta la identificación de las calibraciones y del
          certificado. Un cliente no se borra: se inhabilita.
        </p>
      </header>

      {canWrite ? (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">
              {editingId ? 'Modificar cliente' : 'Nuevo cliente'}
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {FIELDS.map(([key, label]) => (
                <div key={key} className="space-y-1.5">
                  <Label htmlFor={`cli-${key}`}>{label}</Label>
                  <Input
                    id={`cli-${key}`}
                    value={draft[key]}
                    onChange={(event) => setDraft({ ...draft, [key]: event.target.value })}
                  />
                </div>
              ))}
            </div>
            <div className="flex flex-wrap gap-2">
              <Button
                size="sm"
                onClick={save}
                disabled={create.isPending || update.isPending || !draft.company_name.trim()}
              >
                {editingId ? <Save aria-hidden /> : <Plus aria-hidden />}
                {editingId ? 'Guardar cambios' : 'Crear cliente'}
              </Button>
              {editingId ? (
                <Button size="sm" variant="ghost" onClick={cancel}>
                  Cancelar
                </Button>
              ) : null}
            </div>
            {saveError ? <p className="text-destructive text-xs">{String(saveError)}</p> : null}
          </CardContent>
        </Card>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Clientes</CardTitle>
          <CardDescription>
            <Input
              aria-label="Buscar por nombre de empresa"
              placeholder="Buscar por nombre de empresa"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              className="mt-1 max-w-xs"
            />
          </CardDescription>
        </CardHeader>
        <CardContent>
          <ul className="divide-border divide-y">
            {visible.map((client) => (
              <li key={client.id} className="flex flex-wrap items-center gap-3 py-2 text-sm">
                <div className="min-w-48 flex-1">
                  <p className="font-medium">{client.company_name}</p>
                  <p className="text-muted-foreground text-xs">
                    {[client.contact_name, client.email, client.phone]
                      .filter(Boolean)
                      .join(' · ') || 'sin datos de contacto'}
                  </p>
                  {client.address ? (
                    <p className="text-muted-foreground text-xs">{client.address}</p>
                  ) : null}
                </div>
                <Badge variant={client.active ? 'success' : 'destructive'}>
                  {client.active ? 'Habilitado' : 'Inhabilitado'}
                </Badge>
                {canWrite ? (
                  <>
                    <Button size="sm" variant="outline" onClick={() => startEdit(client)}>
                      Modificar
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() =>
                        setStatus.mutate({ id: client.id, active: !client.active })
                      }
                      disabled={setStatus.isPending}
                    >
                      {client.active ? 'Inhabilitar' : 'Habilitar'}
                    </Button>
                  </>
                ) : null}
              </li>
            ))}
            {visible.length === 0 ? (
              <li className="text-muted-foreground py-3 text-sm">
                {clients.length === 0
                  ? 'Aún no hay clientes registrados.'
                  : 'Ningún cliente coincide con la búsqueda.'}
              </li>
            ) : null}
          </ul>
        </CardContent>
      </Card>
    </div>
  );
}
