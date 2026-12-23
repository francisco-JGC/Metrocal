import { useState } from 'react';
import { createFileRoute } from '@tanstack/react-router';
import { queryOptions, useQuery } from '@tanstack/react-query';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { apiRequest } from '@/lib/api-client';

interface AuditEvent {
  id: number;
  occurred_at: string;
  actor_label: string;
  action: string;
  resource_type: string;
  resource_id: string;
  correlation_id?: string;
  payload: Record<string, unknown>;
}

function auditQuery(resourceType: string, resourceId: string) {
  return queryOptions({
    queryKey: ['audit', resourceType, resourceId] as const,
    queryFn: ({ signal }) => {
      const params = new URLSearchParams({ limit: '50' });
      if (resourceType && resourceId) {
        params.set('resource_type', resourceType);
        params.set('resource_id', resourceId);
      }
      return apiRequest<{ items: AuditEvent[] }>(`/v1/audit?${params}`, { signal });
    },
    refetchInterval: 30_000,
  });
}

export const Route = createFileRoute('/audit')({ component: AuditPage });

/**
 * Bitácora de acciones de usuario: append-only, encadenada por hash y con la
 * identidad tomada de la sesión autenticada. Visible para todos los roles.
 */
function AuditPage() {
  const [resourceType, setResourceType] = useState('');
  const [resourceId, setResourceId] = useState('');
  const events = useQuery(auditQuery(resourceType, resourceId));

  return (
    <div className="space-y-5">
      <header className="space-y-1">
        <h1 className="text-lg font-semibold">Auditoría de acciones</h1>
        <p className="text-muted-foreground text-sm">
          Cada cambio de configuración, medición y ejecución queda registrado con el
          usuario real de la sesión, su rol y los valores anterior y nuevo.
        </p>
      </header>

      <div className="flex flex-wrap items-end gap-2">
        <div className="space-y-1">
          <Label htmlFor="rt">Tipo de recurso</Label>
          <Input
            id="rt"
            className="w-52"
            placeholder="p. ej. method_variable"
            value={resourceType}
            onChange={(event) => setResourceType(event.target.value)}
          />
        </div>
        <div className="space-y-1">
          <Label htmlFor="ri">Identificador</Label>
          <Input
            id="ri"
            className="w-72"
            value={resourceId}
            onChange={(event) => setResourceId(event.target.value)}
          />
        </div>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Eventos</CardTitle>
          <CardDescription>De lo más reciente a lo más antiguo.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {(events.data?.items ?? []).map((event) => (
            <details key={event.id} className="border-border rounded-md border p-2 text-sm">
              <summary className="flex cursor-pointer flex-wrap items-center gap-2">
                <Badge variant="outline">{event.action}</Badge>
                <span className="font-medium">{event.actor_label}</span>
                <span className="text-muted-foreground font-mono text-xs">
                  {event.resource_type} · {event.resource_id}
                </span>
                <span className="text-muted-foreground ml-auto text-xs">
                  {event.occurred_at.slice(0, 19).replace('T', ' ')}
                </span>
              </summary>
              <pre className="bg-muted mt-2 overflow-x-auto rounded p-2 text-xs">
                {JSON.stringify(event.payload, null, 2)}
              </pre>
              {event.correlation_id ? (
                <p className="text-muted-foreground mt-1 font-mono text-[10px]">
                  correlación: {event.correlation_id}
                </p>
              ) : null}
            </details>
          ))}
          {events.data && events.data.items.length === 0 ? (
            <p className="text-muted-foreground text-sm">Sin eventos con ese filtro.</p>
          ) : null}
        </CardContent>
      </Card>
    </div>
  );
}
