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
import { definitionQuery, methodsQuery, versionsQuery } from '@/features/methods/api/methods.queries';
import {
  patternsQuery,
  useCreateAmbientPattern,
  useCreateCalculablePattern,
  useCreatePattern,
  useSetPatternStatus,
  useUpdatePattern,
  type AmbientPatternBody,
  type CalculablePatternBody,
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
          {session.canConfigure ? (
            <>
              <CalculableMassDialog methodCode={effectiveMethod} />
              <AmbientPatternDialog methodCode={effectiveMethod} />
              <PatternDialog methodCode={effectiveMethod} />
            </>
          ) : null}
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

const EMPTY_CALCULABLE: CalculablePatternBody = {
  code: '',
  brand: '',
  class: 'M1',
  nominal_mass: 0,
  certificate_error: 0,
  certificate_uncertainty: 0,
  material: '',
  calibration_date: '',
  traceability: '',
  certificate: '',
  usage_type: 'campo',
  next_calibration: '',
};

/**
 * Alta de masa patrón CALCULABLE: se teclea lo mismo que en BD Patron del
 * libro (identidad, clase OIML, masa nominal, error y U del certificado,
 * material y fechas); mpe, masa convencional, deriva y densidad los deriva
 * el método con sus propias tablas. La masa queda lista para calcular y en
 * el catálogo a la vez.
 */
function CalculableMassDialog({ methodCode }: { methodCode: string }) {
  const [open, setOpen] = useState(false);
  const [body, setBody] = useState<CalculablePatternBody>(EMPTY_CALCULABLE);
  const [drafts, setDrafts] = useState({ nominal: '', error: '', uncertainty: '' });
  const versions = useQuery(versionsQuery(methodCode)).data?.items ?? [];
  // Por omisión, la versión más antigua: es la piloto; los clones de prueba
  // aparecen primero (la lista viene de más reciente a más antigua).
  const [versionChoice, setVersionChoice] = useState('');
  const versionId = versionChoice || versions[versions.length - 1]?.id || '';
  const definition = useQuery(definitionQuery(versionId)).data;
  const create = useCreateCalculablePattern(versionId);

  const tableRows = (name: string): unknown[][] =>
    definition?.reference_tables.find((table) => table.name === name)?.rows ?? [];
  const classes = tableRows('nombre_clases_masas')
    .map((row) => String(row[0] ?? ''))
    .filter(Boolean);
  const nominals = tableRows('nombre_vnominal')
    .map((row) => row[0])
    .filter((value): value is number => typeof value === 'number');
  const materials = tableRows('tbl_densidadpatron')
    .map((row) => String(row[0] ?? ''))
    .filter(Boolean);
  const ready = classes.length > 0 && nominals.length > 0 && materials.length > 0;

  const save = () => {
    const feedback = savingToast('Derivando y guardando…');
    create.mutate(
      {
        ...body,
        nominal_mass: Number(drafts.nominal),
        certificate_error: Number(drafts.error),
        certificate_uncertainty: Number(drafts.uncertainty),
      },
      {
        onSuccess: (result) => {
          feedback.success(
            `Masa dada de alta. Derivado: mpe ${result.derived.mpe} g · ρ ${result.derived.density} kg/m³.`,
          );
          setOpen(false);
          setBody(EMPTY_CALCULABLE);
          setDrafts({ nominal: '', error: '', uncertainty: '' });
        },
        onError: (error) => feedback.error(error, 'No fue posible dar de alta la masa'),
      },
    );
  };

  const text = (key: keyof CalculablePatternBody, label: string, type = 'text') => (
    <div className="space-y-1.5">
      <Label htmlFor={`calc-${key}`}>{label}</Label>
      <Input
        id={`calc-${key}`}
        type={type}
        value={String(body[key])}
        onChange={(event) => setBody((held) => ({ ...held, [key]: event.target.value }))}
      />
    </div>
  );
  const numeric = (key: keyof typeof drafts, label: string) => (
    <div className="space-y-1.5">
      <Label htmlFor={`calc-${key}`}>{label}</Label>
      <Input
        id={`calc-${key}`}
        inputMode="decimal"
        value={drafts[key]}
        onChange={(event) => setDrafts((held) => ({ ...held, [key]: event.target.value }))}
      />
    </div>
  );
  const select = (
    key: 'class' | 'material',
    label: string,
    options: Array<string | number>,
    withEmpty: boolean,
  ) => (
    <div className="space-y-1.5">
      <Label htmlFor={`calc-${key}`}>{label}</Label>
      <select
        id={`calc-${key}`}
        className="border-input bg-background h-10 w-full rounded-md border px-3 text-sm"
        value={String(body[key])}
        onChange={(event) => setBody((held) => ({ ...held, [key]: event.target.value }))}
      >
        {withEmpty ? <option value="">— elija —</option> : null}
        {options.map((option) => (
          <option key={String(option)} value={String(option)}>
            {String(option)}
          </option>
        ))}
      </select>
    </div>
  );

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm" variant="outline">
          <Scale aria-hidden /> Nueva masa patrón (calculable)
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[85vh] max-w-2xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Nueva masa patrón calculable</DialogTitle>
          <DialogDescription>
            Se teclea lo mismo que en la BD de patrones del método; la masa convencional, el
            mpe (por clase OIML), la deriva y la densidad (por material) los deriva el método.
            Queda lista para calcular y registrada en el catálogo, todo auditado.
          </DialogDescription>
        </DialogHeader>
        {!ready ? (
          <p className="text-muted-foreground text-sm">
            Esta versión del método no tiene las tablas de BD Patron necesarias (clases,
            nominales y densidades).
          </p>
        ) : (
          <>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="calc-version">Versión del método</Label>
                <select
                  id="calc-version"
                  className="border-input bg-background h-10 w-full rounded-md border px-3 text-sm"
                  value={versionId}
                  onChange={(event) => setVersionChoice(event.target.value)}
                >
                  {versions.map((version) => (
                    <option key={version.id} value={version.id}>
                      {version.label} · {version.status}
                    </option>
                  ))}
                </select>
              </div>
              {text('code', 'Código')}
              {text('brand', 'Marca')}
              {select('class', 'Clase OIML', classes, false)}
              <div className="space-y-1.5">
                <Label htmlFor="calc-nominal">Masa nominal (g)</Label>
                <select
                  id="calc-nominal"
                  className="border-input bg-background h-10 w-full rounded-md border px-3 text-sm"
                  value={drafts.nominal}
                  onChange={(event) =>
                    setDrafts((held) => ({ ...held, nominal: event.target.value }))
                  }
                >
                  <option value="">— elija —</option>
                  {nominals.map((nominal) => (
                    <option key={nominal} value={nominal}>
                      {nominal}
                    </option>
                  ))}
                </select>
                <p className="text-muted-foreground text-xs">
                  Solo los nominales de la tabla de tolerancias del método.
                </p>
              </div>
              {numeric('error', 'Error del certificado δmc (g)')}
              {numeric('uncertainty', 'Incertidumbre del certificado U (g)')}
              {select('material', 'Material', materials, true)}
              {text('calibration_date', 'Fecha de calibración', 'date')}
              {text('next_calibration', 'Próxima calibración', 'date')}
              {text('certificate', 'Certificado')}
              <div className="sm:col-span-2">{text('traceability', 'Trazabilidad')}</div>
            </div>
            <Button
              onClick={save}
              disabled={
                create.isPending ||
                body.code.trim() === '' ||
                drafts.nominal === '' ||
                body.material === ''
              }
            >
              {create.isPending ? 'Derivando…' : 'Derivar y dar de alta'}
            </Button>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

const EMPTY_AMBIENT: AmbientPatternBody = {
  code: '',
  brand: '',
  t_max: 0,
  t_resolution: 0,
  rh_resolution: 0,
  t_accuracy: 0,
  rh_accuracy: 0,
  t_uncertainty: 0,
  rh_uncertainty: 0,
  calibration_date: '',
  equipment: 'Termo higrómetro',
  traceability: '',
  certificate: '',
  usage_type: 'campo',
  next_calibration: '',
};

const AMBIENT_NUMBER_FIELDS = [
  ['t_max', 't máx (°C)'],
  ['t_resolution', 'Resolución t (°C)'],
  ['rh_resolution', 'Resolución HR (%)'],
  ['t_accuracy', 'Exactitud ± t (°C)'],
  ['rh_accuracy', 'Exactitud ± HR (%)'],
  ['t_uncertainty', 'Incertidumbre t del certificado (°C)'],
  ['rh_uncertainty', 'Incertidumbre HR del certificado (%)'],
] as const;

/**
 * Alta de equipo ambiental calculable: entra a la tabla del método (las
 * incertidumbres del certificado alimentan General!I9/I14) y al catálogo
 * compartido entre métodos. El libro solo admitía cinco equipos y se
 * mantenía sobrescribiendo filas; aquí el catálogo crece.
 */
function AmbientPatternDialog({ methodCode }: { methodCode: string }) {
  const [open, setOpen] = useState(false);
  const [body, setBody] = useState<AmbientPatternBody>(EMPTY_AMBIENT);
  const [numbers, setNumbers] = useState<Record<string, string>>({});
  const versions = useQuery(versionsQuery(methodCode)).data?.items ?? [];
  const [versionChoice, setVersionChoice] = useState('');
  const versionId = versionChoice || versions[versions.length - 1]?.id || '';
  const create = useCreateAmbientPattern(versionId);

  const save = () => {
    const feedback = savingToast('Guardando el equipo…');
    const payload = { ...body } as AmbientPatternBody & Record<string, unknown>;
    for (const [key] of AMBIENT_NUMBER_FIELDS) payload[key] = Number(numbers[key] ?? '');
    create.mutate(payload, {
      onSuccess: () => {
        feedback.success('Equipo ambiental dado de alta: listo para calcular.');
        setOpen(false);
        setBody(EMPTY_AMBIENT);
        setNumbers({});
      },
      onError: (error) => feedback.error(error, 'No fue posible dar de alta el equipo'),
    });
  };

  const text = (key: keyof AmbientPatternBody, label: string, type = 'text') => (
    <div className="space-y-1.5">
      <Label htmlFor={`amb-${key}`}>{label}</Label>
      <Input
        id={`amb-${key}`}
        type={type}
        value={String(body[key])}
        onChange={(event) => setBody((held) => ({ ...held, [key]: event.target.value }))}
      />
    </div>
  );

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm" variant="outline">
          <Plus aria-hidden /> Nuevo equipo ambiental
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[85vh] max-w-2xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Nuevo equipo ambiental calculable</DialogTitle>
          <DialogDescription>
            Termohigrómetro o barómetro con los valores de su certificado: las incertidumbres
            alimentan el cálculo de las condiciones ambientales. Queda en el catálogo
            compartido entre métodos.
          </DialogDescription>
        </DialogHeader>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="amb-version">Versión del método</Label>
            <select
              id="amb-version"
              className="border-input bg-background h-10 w-full rounded-md border px-3 text-sm"
              value={versionId}
              onChange={(event) => setVersionChoice(event.target.value)}
            >
              {versions.map((version) => (
                <option key={version.id} value={version.id}>
                  {version.label} · {version.status}
                </option>
              ))}
            </select>
          </div>
          {text('code', 'Código')}
          {text('brand', 'Marca')}
          {text('equipment', 'Equipo (tipo)')}
          {text('calibration_date', 'Fecha de calibración', 'date')}
          {AMBIENT_NUMBER_FIELDS.map(([key, label]) => (
            <div key={key} className="space-y-1.5">
              <Label htmlFor={`amb-${key}`}>{label}</Label>
              <Input
                id={`amb-${key}`}
                inputMode="decimal"
                value={numbers[key] ?? ''}
                onChange={(event) =>
                  setNumbers((held) => ({ ...held, [key]: event.target.value }))
                }
              />
            </div>
          ))}
          {text('next_calibration', 'Próxima calibración', 'date')}
          {text('certificate', 'Certificado')}
          <div className="sm:col-span-2">{text('traceability', 'Trazabilidad')}</div>
        </div>
        <Button
          onClick={save}
          disabled={
            create.isPending ||
            body.code.trim() === '' ||
            (numbers['t_uncertainty'] ?? '') === '' ||
            (numbers['rh_uncertainty'] ?? '') === ''
          }
        >
          {create.isPending ? 'Guardando…' : 'Dar de alta'}
        </Button>
      </DialogContent>
    </Dialog>
  );
}
