import { useMemo, useState } from 'react';
import { createFileRoute, Link } from '@tanstack/react-router';
import { ArrowLeft, ArrowRight, Eraser, FileText, Play } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { definitionQuery } from '@/features/methods/api/methods.queries';
import { semanticName, subprocessOf } from '@/features/methods/semantics.gen';
import { BlockCaptureTable } from '@/features/calibration/components/block-capture-table';
import { PointResults } from '@/features/calibration/components/point-results';
import { useDefinitionCapture } from '@/features/calibration/hooks/use-definition-capture';
import { DynamicForm } from '@/features/forms/components/dynamic-form';
import { useSession } from '@/features/auth/hooks/use-session';
import { TraceView } from '@/features/audit/components/trace-view';
import type { Variable } from '@/features/methods/api/types';

export const Route = createFileRoute('/calibrate/$versionId')({
  loader: ({ context, params }) =>
    context.queryClient.ensureQueryData(definitionQuery(params.versionId)),
  component: CalibratePage,
});

/** Etapas del recorrido del técnico, en orden metrológico. */
const STAGES = [
  { key: 'identificacion', title: 'Identificación' },
  { key: 'ambiente', title: 'Condiciones ambientales' },
  { key: 'patrones', title: 'Patrones' },
  { key: 'linealidad', title: 'Puntos de calibración' },
  { key: 'repetibilidad', title: 'Repetibilidad' },
  { key: 'excentricidad', title: 'Excentricidad' },
  { key: 'resultados', title: 'Resultados' },
] as const;

type StageKey = (typeof STAGES)[number]['key'];

/** Etapa en la que el técnico captura cada entrada escalar. */
function stageOfScalar(key: string): StageKey {
  if (key === 'PuntoRep') return 'repetibilidad';
  if (key === 'PuntoEcc') return 'excentricidad';
  const subprocess = subprocessOf(key);
  if (subprocess === 'ambiente') return 'ambiente';
  // Identificación: unidad, resolución, ΔT de convección, unidad 2ª tabla.
  return 'identificacion';
}

/** Etapa de cada bloque de captura. */
function stageOfBlock(name: string): StageKey {
  if (name.startsWith('comp_punto_') || name === 'empuje') return 'patrones';
  if (name === 'repetibilidad') return 'repetibilidad';
  if (name === 'excentricidad') return 'excentricidad';
  return 'linealidad';
}

const STAGE_HELP: Record<StageKey, string> = {
  identificacion:
    'Datos del instrumento y de la calibración. Con la referencia rellena se crea una ' +
    'calibración real y el certificado imprimirá estos datos.',
  ambiente:
    'Lecturas al inicio y al final. De aquí salen la densidad del aire y las ' +
    'correcciones por empuje.',
  patrones:
    'Escriba el código de catálogo de cada patrón que compone cada punto (una fila ' +
    'por masa). En «patrones en uso» repita cada código una sola vez: alimenta el ' +
    'cálculo de empuje.',
  linealidad:
    'La fila 1 es el punto cero (sin carga). Capture indicación y lectura sin carga ' +
    'por fila; la masa de referencia se calcula sola desde los patrones.',
  repetibilidad:
    'Cinco mediciones repetidas en el punto elegido. Indique arriba qué punto usa.',
  excentricidad:
    'Centro y cuatro posiciones del plato con la misma carga. Indique arriba qué ' +
    'punto usa.',
  resultados:
    'Procese y consulte el error, el factor k, la incertidumbre expandida y la CMC ' +
    'por punto. Todo es provisional: ningún método está aprobado.',
};

/**
 * Captura de calibración por etapas: el técnico ve nombres metrológicos y
 * ayudas, nunca identificadores internos ni expresiones del DSL. Solo
 * compone; la lógica vive en `useDefinitionCapture` (sin cambios de motor).
 */
function CalibratePage() {
  const { versionId } = Route.useParams();
  const capture = useDefinitionCapture(versionId);
  const session = useSession();
  const definition = capture.definition.data;
  const [stage, setStage] = useState<StageKey>('identificacion');

  const scalarsByStage = useMemo(() => {
    const groups = new Map<StageKey, Variable[]>();
    for (const variable of capture.scalarInputs) {
      const key = stageOfScalar(variable.key);
      groups.set(key, [...(groups.get(key) ?? []), variable]);
    }
    return groups;
  }, [capture.scalarInputs]);

  if (!definition) return <p className="text-muted-foreground text-sm">Cargando…</p>;

  // Con formulario configurado por el diseñador, se respeta tal cual.
  if (definition.sections.length > 0) {
    return (
      <ConfiguredCapture
        versionId={versionId}
        capture={capture}
        canOperate={session.canOperate}
      />
    );
  }

  const stageIndex = STAGES.findIndex((candidate) => candidate.key === stage);
  const blocksInStage = capture.blocks.filter(({ block }) => stageOfBlock(block.name) === stage);
  const scalarsInStage = scalarsByStage.get(stage) ?? [];
  const labelOf = (qualified: string, key: string) => {
    const name = semanticName(qualified);
    return name === qualified ? key : name;
  };

  return (
    <div className="space-y-5">
      <header className="space-y-1">
        <Link
          to="/versions/$id"
          params={{ id: versionId }}
          className="text-muted-foreground text-xs hover:underline"
        >
          ← {definition.method.code} · {definition.version.label}
        </Link>
        <h1 className="text-lg font-semibold">Calibración paso a paso</h1>
        <p className="text-muted-foreground text-sm">
          El borrador se guarda automáticamente en este dispositivo.
        </p>
      </header>

      {/* Navegación por etapas */}
      <nav aria-label="Etapas" className="flex flex-wrap gap-1">
        {STAGES.map((item, index) => (
          <button
            key={item.key}
            type="button"
            onClick={() => setStage(item.key)}
            className={
              'rounded-full px-3 py-1.5 text-xs ' +
              (item.key === stage
                ? 'bg-primary text-primary-foreground'
                : 'bg-muted text-muted-foreground hover:bg-accent')
            }
          >
            {index + 1}. {item.title}
          </button>
        ))}
      </nav>

      <Card>
        <CardHeader>
          <CardTitle>{STAGES[stageIndex]!.title}</CardTitle>
          <CardDescription>{STAGE_HELP[stage]}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-5">
          {stage === 'identificacion' ? (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {(
                [
                  ['reference', 'Referencia de la calibración'],
                  ['certificate_number', 'Nº de certificado (provisional)'],
                  ['instrument_code', 'Código del instrumento'],
                  ['technician', 'Técnico'],
                  ['client_name', 'Cliente'],
                  ['client_address', 'Dirección del cliente'],
                ] as const
              ).map(([key, label]) => (
                <div key={key} className="space-y-1.5">
                  <Label htmlFor={`adm-${key}`}>{label}</Label>
                  <Input
                    id={`adm-${key}`}
                    value={capture.state.admin?.[key] ?? ''}
                    onChange={(event) => capture.setAdmin(key, event.target.value)}
                    disabled={!session.canOperate}
                  />
                </div>
              ))}
            </div>
          ) : null}

          {scalarsInStage.length > 0 ? (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {scalarsInStage.map((variable) => (
                <div key={variable.key} className="space-y-1.5">
                  <Label htmlFor={`in-${variable.key}`}>
                    {labelOf(variable.key, variable.key)}
                    {variable.unit ? (
                      <span className="text-muted-foreground"> ({variable.unit})</span>
                    ) : null}
                  </Label>
                  <Input
                    id={`in-${variable.key}`}
                    inputMode={variable.data_type === 'text' ? 'text' : 'decimal'}
                    value={capture.state.scalars[variable.key] ?? ''}
                    onChange={(event) => capture.setScalar(variable.key, event.target.value)}
                    disabled={!session.canOperate}
                  />
                  {variable.description ? (
                    <p className="text-muted-foreground text-xs">
                      {variable.description.split('. ').slice(1).join('. ')}
                    </p>
                  ) : null}
                </div>
              ))}
            </div>
          ) : null}

          {blocksInStage.map(({ block, columns, fixedGrid }) => (
            <section key={block.name} className="space-y-2">
              <h2 className="flex items-center gap-2 text-sm font-semibold">
                {stage === 'patrones'
                  ? block.name === 'empuje'
                    ? 'Patrones en uso (para el empuje del aire)'
                    : `Punto ${block.name.replace('comp_punto_', '')}`
                  : STAGES[stageIndex]!.title}
                <Badge variant="outline">
                  {fixedGrid ? `${block.min_rows} filas` : 'filas según patrones'}
                </Badge>
              </h2>
              <BlockCaptureTable
                block={block}
                columns={columns}
                labelOf={labelOf}
                rows={capture.state.rows[block.name] ?? []}
                fixedGrid={fixedGrid}
                onCell={(row, column, value) => capture.setCell(block.name, row, column, value)}
                onAddRow={() => capture.addRow(block.name)}
                onRemoveRow={(row) => capture.removeRow(block.name, row)}
                disabled={!session.canOperate}
              />
            </section>
          ))}

          {stage === 'resultados' ? (
            <div className="space-y-4">
              <div className="flex flex-wrap gap-2">
                <Button
                  onClick={() => void capture.execute()}
                  disabled={capture.executing || !session.canOperate}
                >
                  <Play aria-hidden />
                  {capture.executing ? 'Procesando…' : 'Procesar calibración'}
                </Button>
                <Button variant="outline" onClick={capture.clearDraft} disabled={capture.executing}>
                  <Eraser aria-hidden />
                  Limpiar borrador
                </Button>
              </div>
              {capture.executionError ? (
                <p role="alert" className="text-destructive text-sm">
                  La ejecución falló: {String(capture.executionError)}
                </p>
              ) : null}
              {capture.run ? (
                <div className="space-y-4">
                  <p className="text-sm">
                    Ejecución{' '}
                    <Badge variant={capture.run.status === 'ok' ? 'success' : 'destructive'}>
                      {capture.run.status}
                    </Badge>{' '}
                    <span className="text-muted-foreground text-xs">
                      (todos los resultados son provisionales)
                    </span>
                  </p>
                  {capture.run.status === 'ok' ? <PointResults run={capture.run} /> : null}
                  <Button size="sm" variant="outline" asChild>
                    <Link to="/certificates/$versionId" params={{ versionId }}>
                      <FileText aria-hidden />
                      Generar el certificado
                    </Link>
                  </Button>
                  {capture.run.trace ? (
                    <details>
                      <summary className="text-muted-foreground cursor-pointer text-xs">
                        Auditoría matemática de la ejecución (avanzado)
                      </summary>
                      <TraceView run={capture.run} />
                    </details>
                  ) : null}
                </div>
              ) : null}
            </div>
          ) : null}
        </CardContent>
      </Card>

      <div className="flex justify-between">
        <Button
          variant="outline"
          disabled={stageIndex === 0}
          onClick={() => setStage(STAGES[stageIndex - 1]!.key)}
        >
          <ArrowLeft aria-hidden />
          Anterior
        </Button>
        <Button
          variant="outline"
          disabled={stageIndex === STAGES.length - 1}
          onClick={() => setStage(STAGES[stageIndex + 1]!.key)}
        >
          Siguiente
          <ArrowRight aria-hidden />
        </Button>
      </div>
    </div>
  );
}

/** Captura con formulario configurado por el diseñador (sin asistente). */
function ConfiguredCapture({
  versionId,
  capture,
  canOperate,
}: {
  versionId: string;
  capture: ReturnType<typeof useDefinitionCapture>;
  canOperate: boolean;
}) {
  const definition = capture.definition.data!;
  return (
    <div className="space-y-5">
      <header className="space-y-1">
        <Link
          to="/versions/$id"
          params={{ id: versionId }}
          className="text-muted-foreground text-xs hover:underline"
        >
          ← {definition.method.code} · {definition.version.label}
        </Link>
        <h1 className="text-lg font-semibold">Captura de calibración</h1>
      </header>
      <Card>
        <CardContent className="pt-6">
          <DynamicForm
            sections={definition.sections}
            scalars={capture.state.scalars}
            rows={capture.state.rows}
            onScalar={capture.setScalar}
            onCell={(block, row, column, value) => capture.setCell(block, row, column, value)}
            onAddRow={(block) => capture.addRow(block)}
            onRemoveRow={(block, row) => capture.removeRow(block, row)}
            disabled={!canOperate}
          />
        </CardContent>
      </Card>
      <div className="flex flex-wrap gap-2">
        <Button onClick={() => void capture.execute()} disabled={capture.executing || !canOperate}>
          <Play aria-hidden />
          {capture.executing ? 'Procesando…' : 'Procesar calibración'}
        </Button>
        <Button variant="outline" onClick={capture.clearDraft} disabled={capture.executing}>
          <Eraser aria-hidden />
          Limpiar borrador
        </Button>
      </div>
      {capture.run ? (
        <p className="text-sm">
          Ejecución{' '}
          <Badge variant={capture.run.status === 'ok' ? 'success' : 'destructive'}>
            {capture.run.status}
          </Badge>
        </p>
      ) : null}
      {capture.executionError ? (
        <p role="alert" className="text-destructive text-sm">
          La ejecución falló: {String(capture.executionError)}
        </p>
      ) : null}
    </div>
  );
}
