import { useState } from 'react';
import { createFileRoute, Link } from '@tanstack/react-router';
import { useQuery } from '@tanstack/react-query';
import { ClipboardList, Play, Plus, Printer, Search } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card, CardContent } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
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
  methodsQuery,
  sessionsQuery,
  versionsQuery,
} from '@/features/methods/api/methods.queries';
import { useSession } from '@/features/auth/hooks/use-session';

export const Route = createFileRoute('/calibrations')({
  component: CalibrationsPage,
});

/** Estado de una sesión, en el idioma del laboratorio. */
export const SESSION_STATUS: Record<
  string,
  { label: string; variant: 'secondary' | 'outline' | 'success' | 'warning' }
> = {
  draft: { label: 'borrador', variant: 'outline' },
  captured: { label: 'capturada', variant: 'secondary' },
  calculated: { label: 'calculada', variant: 'warning' },
  in_review: { label: 'en revisión', variant: 'warning' },
  approved: { label: 'revisada', variant: 'success' },
};

/**
 * Calibraciones: el trabajo diario. Empezar una calibración con un método y
 * seguir las registradas con su estado. Nada de versiones, variables ni
 * motores: eso vive en Configuración.
 */
function CalibrationsPage() {
  const auth = useSession();
  const sessions = useQuery(sessionsQuery);
  const [search, setSearch] = useState('');

  const items = sessions.data?.items ?? [];
  const visible = items.filter((item) =>
    `${item.reference} ${item.client_name ?? ''} ${item.instrument_code ?? ''}`
      .toLowerCase()
      .includes(search.trim().toLowerCase()),
  );

  return (
    <div className="animate-in fade-in slide-in-from-bottom-2 space-y-5 duration-300">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div className="space-y-1">
          <h1 className="text-lg font-semibold">Calibraciones</h1>
          <p className="text-muted-foreground text-sm">
            Empiece una calibración, continúe las que están en curso y lleve las calculadas
            a revisión y certificado.
          </p>
        </div>
        {auth.canOperate ? <NewCalibrationDialog /> : null}
      </header>

      <Card>
        <CardContent className="space-y-3 pt-6">
          <div className="relative max-w-sm">
            <Search aria-hidden className="text-muted-foreground absolute top-2.5 left-3 size-4" />
            <Input
              aria-label="Buscar por referencia, cliente o equipo"
              placeholder="Buscar por referencia, cliente o equipo"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              className="pl-9"
            />
          </div>

          {sessions.isPending ? (
            <div className="space-y-2">
              {[1, 2, 3, 4].map((row) => (
                <Skeleton key={row} className="h-12 w-full" />
              ))}
            </div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Referencia</TableHead>
                  <TableHead>Cliente · equipo</TableHead>
                  <TableHead>Nº certificado</TableHead>
                  <TableHead>Estado</TableHead>
                  <TableHead>
                    <span className="sr-only">Acciones</span>
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {visible.map((item) => {
                  const status = SESSION_STATUS[item.status] ?? {
                    label: item.status,
                    variant: 'outline' as const,
                  };
                  const inProgress = ['draft', 'captured'].includes(item.status);
                  return (
                    <TableRow key={item.id}>
                      <TableCell>
                        <p className="font-medium">{item.reference}</p>
                        <p className="text-muted-foreground text-xs">
                          {new Date(item.created_at).toLocaleDateString('es-NI')}
                        </p>
                      </TableCell>
                      <TableCell className="text-muted-foreground">
                        {item.client_name || 'sin cliente'} · {item.instrument_code || 'sin equipo'}
                      </TableCell>
                      <TableCell>
                        {item.certificate_number ? (
                          <span className="font-mono text-xs">{item.certificate_number}</span>
                        ) : (
                          <span className="text-muted-foreground">—</span>
                        )}
                      </TableCell>
                      <TableCell>
                        <Badge variant={status.variant}>{status.label}</Badge>
                      </TableCell>
                      <TableCell>
                        <div className="flex justify-end gap-1.5">
                          {inProgress && auth.canOperate ? (
                            <Button size="sm" asChild>
                              <Link
                                to="/calibrate/$versionId"
                                params={{ versionId: item.version_id }}
                                search={{ session: item.id }}
                              >
                                <Play aria-hidden /> Continuar
                              </Link>
                            </Button>
                          ) : null}
                          <Button size="sm" variant="outline" asChild>
                            <Link to="/certificates" search={{ session: item.id }}>
                              Certificado
                            </Link>
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  );
                })}
                {visible.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={5} className="text-muted-foreground py-10 text-center">
                      <ClipboardList aria-hidden className="mx-auto mb-2 size-8 opacity-40" />
                      {items.length === 0
                        ? 'Aún no hay calibraciones. Empiece una con «Nueva calibración».'
                        : 'Ninguna calibración coincide con la búsqueda.'}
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

/** Elegir el método en un modal y abrir el asistente (u hoja de campo). */
function NewCalibrationDialog() {
  const methods = useQuery(methodsQuery).data?.items ?? [];
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm">
          <Plus aria-hidden /> Nueva calibración
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Nueva calibración</DialogTitle>
          <DialogDescription>
            Elija el método: el asistente lo guía paso a paso en el orden del laboratorio y
            al final procesa y genera el certificado (borrador).
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-2">
          {methods.map((method) => (
            <MethodStartRow key={method.code} code={method.code} name={method.name} />
          ))}
          {methods.length === 0 ? (
            <p className="text-muted-foreground text-sm">
              No hay métodos configurados todavía (Configuración → Métodos de cálculo).
            </p>
          ) : null}
        </div>
      </DialogContent>
    </Dialog>
  );
}

/** Fila de método dentro del modal: calibrar o imprimir la hoja de campo. */
function MethodStartRow({ code, name }: { code: string; name: string }) {
  const versions = useQuery(versionsQuery(code));
  const latest = versions.data?.items[0];
  return (
    <div className="border-border flex flex-wrap items-center gap-3 rounded-md border p-3">
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium">{name}</p>
        <p className="text-muted-foreground font-mono text-xs">{code}</p>
      </div>
      {latest ? (
        <>
          <Button size="sm" asChild>
            <Link to="/calibrate/$versionId" params={{ versionId: latest.id }}>
              <ClipboardList aria-hidden /> Calibrar
            </Link>
          </Button>
          <Button size="sm" variant="outline" asChild>
            <Link to="/annotation/$versionId" params={{ versionId: latest.id }}>
              <Printer aria-hidden /> Hoja de campo
            </Link>
          </Button>
        </>
      ) : (
        <Skeleton className="h-9 w-40" />
      )}
    </div>
  );
}
