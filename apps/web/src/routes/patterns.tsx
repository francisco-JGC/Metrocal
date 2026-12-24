import { useState } from 'react';
import { createFileRoute } from '@tanstack/react-router';
import { useQuery } from '@tanstack/react-query';
import { Pencil, Plus, Scale } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card, CardContent } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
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
import { methodsQuery } from '@/features/methods/api/methods.queries';
import {
  patternsQuery,
  useCreatePattern,
  useSetPatternStatus,
  useUpdatePattern,
  type Pattern,
  type PatternBody,
} from '@/features/patterns/api/patterns.queries';
import { useSession } from '@/features/auth/hooks/use-session';
import { savingToast } from '@/lib/feedback';

export const Route = createFileRoute('/patterns')({
  component: PatternsPage,
});

/**
 * Catálogo de patrones por método: las masas patrón y termohigrómetros que
 * alimentan los selects de la captura y la tabla de patrones del certificado.
 * Un patrón no se borra jamás: se inhabilita (y deja de ser elegible).
 */
function PatternsPage() {
  const session = useSession();
  const methods = useQuery(methodsQuery).data?.items ?? [];
  const [methodCode, setMethodCode] = useState('');
  const effectiveMethod = methodCode || methods[0]?.code || '';
  const patterns = useQuery(patternsQuery(effectiveMethod));
  const items = patterns.data?.items ?? [];

  const groups = new Map<string, Pattern[]>();
  for (const item of items) {
    groups.set(item.equipment, [...(groups.get(item.equipment) ?? []), item]);
  }

  return (
    <div className="animate-in fade-in slide-in-from-bottom-2 space-y-5 duration-300">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div className="space-y-1">
          <h1 className="text-lg font-semibold">Patrones del método</h1>
          <p className="text-muted-foreground text-sm">
            Los equipos patrón que la captura ofrece en sus selectores. Inhabilitar un patrón lo
            retira de la captura sin borrar su historia. Sus valores metrológicos viven en las
            tablas de referencia del método y los mantiene quien versiona el método.
          </p>
        </div>
        <div className="flex items-end gap-2">
          <label className="text-sm" htmlFor="pattern-method">
            <span className="text-muted-foreground mr-2 text-xs">Método</span>
            <select
              id="pattern-method"
              className="border-input bg-background h-9 rounded-md border px-3 text-sm"
              value={effectiveMethod}
              onChange={(event) => setMethodCode(event.target.value)}
            >
              {methods.map((method) => (
                <option key={method.code} value={method.code}>
                  {method.code}
                </option>
              ))}
            </select>
          </label>
          {session.canConfigure ? <PatternDialog methodCode={effectiveMethod} /> : null}
        </div>
      </header>

      {patterns.isPending ? (
        <div className="space-y-2">
          {[1, 2, 3, 4].map((row) => (
            <Skeleton key={row} className="h-12 w-full" />
          ))}
        </div>
      ) : (
        [...groups.entries()].map(([equipment, group]) => (
          <Card key={equipment}>
            <CardContent className="pt-6">
              <h2 className="mb-2 flex items-center gap-2 text-sm font-semibold">
                <Scale aria-hidden className="text-muted-foreground size-4" />
                {equipment || 'Sin tipo'}
                <Badge variant="outline">{group.length}</Badge>
                {group.some((item) => item.method_code === 'all') ? (
                  <span className="text-muted-foreground text-xs font-normal">
                    compartido entre métodos
                  </span>
                ) : null}
              </h2>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Código</TableHead>
                    <TableHead>Marca</TableHead>
                    <TableHead>Trazabilidad</TableHead>
                    <TableHead>Próx. calibración</TableHead>
                    <TableHead>Estado</TableHead>
                    <TableHead>
                      <span className="sr-only">Acciones</span>
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {group.map((item) => (
                    <TableRow key={item.id}>
                      <TableCell className="font-mono text-xs">{item.code}</TableCell>
                      <TableCell className="text-muted-foreground">{item.brand || '—'}</TableCell>
                      <TableCell className="text-muted-foreground max-w-80 truncate">
                        {item.traceability || '—'}
                      </TableCell>
                      <TableCell className="text-muted-foreground">
                        {item.next_calibration || '—'}
                      </TableCell>
                      <TableCell>
                        <Badge variant={item.active ? 'success' : 'outline'}>
                          {item.active ? 'activo' : 'inhabilitado'}
                        </Badge>
                      </TableCell>
                      <TableCell>
                        {session.canConfigure ? (
                          <div className="flex justify-end gap-1.5">
                            <PatternDialog methodCode={effectiveMethod} pattern={item} />
                            <StatusDialog pattern={item} />
                          </div>
                        ) : null}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        ))
      )}
      {!patterns.isPending && items.length === 0 ? (
        <Card>
          <CardContent className="text-muted-foreground pt-6 text-sm">
            Este método aún no tiene patrones en su catálogo.
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}

const EMPTY: PatternBody = {
  equipment: 'Masa Patrón',
  code: '',
  brand: '',
  traceability: '',
  certificate: '',
  usage_type: 'campo',
  next_calibration: '',
};

/** Alta o edición de un patrón en un modal. */
function PatternDialog({ methodCode, pattern }: { methodCode: string; pattern?: Pattern }) {
  const [open, setOpen] = useState(false);
  const [body, setBody] = useState<PatternBody>(EMPTY);
  const create = useCreatePattern(methodCode);
  const update = useUpdatePattern();
  const pending = create.isPending || update.isPending;

  const openWith = (next: boolean) => {
    setOpen(next);
    if (next) {
      setBody(
        pattern
          ? {
              equipment: pattern.equipment,
              code: pattern.code,
              brand: pattern.brand,
              traceability: pattern.traceability,
              certificate: pattern.certificate,
              usage_type: pattern.usage_type,
              next_calibration: pattern.next_calibration,
            }
          : EMPTY,
      );
    }
  };
  const save = () => {
    const feedback = savingToast();
    const done = {
      onSuccess: () => {
        feedback.success('Patrón guardado.');
        setOpen(false);
      },
      onError: (error: unknown) => feedback.error(error, 'No fue posible guardar el patrón'),
    };
    if (pattern) update.mutate({ id: pattern.id, ...body }, done);
    else create.mutate(body, done);
  };

  const field = (key: keyof PatternBody, label: string, type = 'text') => (
    <div className="space-y-1.5">
      <Label htmlFor={`pat-${key}`}>{label}</Label>
      <Input
        id={`pat-${key}`}
        type={type}
        value={body[key]}
        onChange={(event) => setBody((held) => ({ ...held, [key]: event.target.value }))}
      />
    </div>
  );

  return (
    <Dialog open={open} onOpenChange={openWith}>
      <DialogTrigger asChild>
        {pattern ? (
          <Button size="sm" variant="ghost" aria-label={`Editar ${pattern.code}`}>
            <Pencil aria-hidden />
          </Button>
        ) : (
          <Button size="sm">
            <Plus aria-hidden /> Nuevo patrón
          </Button>
        )}
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{pattern ? `Editar ${pattern.code}` : 'Nuevo patrón'}</DialogTitle>
          <DialogDescription>
            {pattern
              ? 'Los cambios quedan auditados con su antes y su después.'
              : `Se añade al catálogo de ${methodCode}. Para que la calibración calcule con él, su código debe existir también en la tabla de referencia del método.`}
          </DialogDescription>
        </DialogHeader>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {field('code', 'Código')}
          {field('equipment', 'Equipo')}
          {field('brand', 'Marca')}
          {field('usage_type', 'Tipo (campo/laboratorio)')}
          {field('next_calibration', 'Próxima calibración', 'date')}
          {field('certificate', 'Certificado')}
          <div className="sm:col-span-2">{field('traceability', 'Trazabilidad')}</div>
        </div>
        <Button onClick={save} disabled={pending || body.code.trim() === ''}>
          {pending ? 'Guardando…' : 'Guardar'}
        </Button>
      </DialogContent>
    </Dialog>
  );
}

/** Habilitar o inhabilitar, con su consecuencia explicada. */
function StatusDialog({ pattern }: { pattern: Pattern }) {
  const setStatus = useSetPatternStatus();
  const act = () => {
    const feedback = savingToast();
    setStatus.mutate(
      { id: pattern.id, active: !pattern.active },
      {
        onSuccess: () =>
          feedback.success(pattern.active ? 'Patrón inhabilitado.' : 'Patrón habilitado.'),
        onError: (error) => feedback.error(error, 'No fue posible cambiar el estado'),
      },
    );
  };
  return (
    <AlertDialog>
      <AlertDialogTrigger asChild>
        <Button size="sm" variant="outline">
          {pattern.active ? 'Inhabilitar' : 'Habilitar'}
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogTitle>
          {pattern.active ? 'Inhabilitar' : 'Habilitar'} {pattern.code}
        </AlertDialogTitle>
        <AlertDialogDescription>
          {pattern.active
            ? 'Dejará de ofrecerse en la captura. Las calibraciones que ya lo usaron no cambian; el patrón no se borra.'
            : 'Volverá a ofrecerse en los selectores de la captura.'}
        </AlertDialogDescription>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancelar</AlertDialogCancel>
          <AlertDialogAction onClick={act}>
            {pattern.active ? 'Inhabilitar' : 'Habilitar'}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
