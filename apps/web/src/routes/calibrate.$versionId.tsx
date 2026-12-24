import { useEffect, useMemo, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { createFileRoute, Link } from '@tanstack/react-router';
import { ArrowLeft, ArrowRight, Eraser, FileText, Play } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  definitionQuery,
  useGenerateCertificatePDF,
} from '@/features/methods/api/methods.queries';
import { semanticName, subprocessOf } from '@/features/methods/semantics.gen';
import { BlockCaptureTable } from '@/features/calibration/components/block-capture-table';
import { PointResults } from '@/features/calibration/components/point-results';
import { useDefinitionCapture } from '@/features/calibration/hooks/use-definition-capture';
import { DynamicForm } from '@/features/forms/components/dynamic-form';
import { useSession } from '@/features/auth/hooks/use-session';
import { LinearityPoints } from '@/features/calibration/components/linearity-points';
import { patternsQuery } from '@/features/patterns/api/patterns.queries';
import {
  certificateProfileFor,
  certificateProfileReason,
} from '@/features/calibration/certificate-profile';
import { clientsQuery } from '@/features/clients/api/clients.queries';
import { TraceView } from '@/features/audit/components/trace-view';
import type { Variable } from '@/features/methods/api/types';

interface CalibrateSearch {
  session?: string;
}

export const Route = createFileRoute('/calibrate/$versionId')({
  validateSearch: (search: Record<string, unknown>): CalibrateSearch =>
    typeof search['session'] === 'string' ? { session: search['session'] } : {},
  loader: ({ context, params }) =>
    context.queryClient.ensureQueryData(definitionQuery(params.versionId)),
  component: CalibratePage,
});

/** Etapas del recorrido del técnico, en el orden físico del laboratorio
 * (el mismo del sistema en producción): excentricidad y repetibilidad se
 * ensayan antes de recorrer los puntos de carga. */
const STAGES = [
  { key: 'identificacion', title: 'Identificación' },
  { key: 'ambiente', title: 'Condiciones ambientales' },
  { key: 'excentricidad', title: 'Excentricidad' },
  { key: 'repetibilidad', title: 'Repetibilidad' },
  { key: 'linealidad', title: 'Puntos de calibración' },
  { key: 'resultados', title: 'Resultados' },
] as const;

/** Posiciones del receptor de carga en la prueba de excentricidad. */
const ECCENTRICITY_POSITIONS = ['Centro', 'Frente', 'Atrás', 'Izquierda', 'Derecha'];

/** Selects con las MISMAS opciones de la app de campo. */
const SCALAR_SELECTS: Record<string, Array<{ value: string; label: string }>> = {
  UnidadEscala: [
    { value: 'kg', label: 'kg' },
    { value: 'lb', label: 'lb' },
    { value: 'g', label: 'g' },
  ],
  c_ku_e_w34: [
    { value: '', label: 'NO MOSTRAR' },
    { value: 'lb', label: 'lb' },
    { value: 'kg', label: 'kg' },
  ],
  PuntoRep: Array.from({ length: 10 }, (_, i) => ({ value: String(i + 1), label: String(i + 1) })),
  PuntoEcc: Array.from({ length: 10 }, (_, i) => ({ value: String(i + 1), label: String(i + 1) })),
};

/** Opciones estáticas del lugar de calibración (las de la app de campo). */
const CALIBRATION_LOCATIONS = ['Lab. Metrocal', 'in situ'];

/** Campos del instrumento con las MISMAS etiquetas de la app de campo;
 * viajan con su etiqueta al certificado. */
const EQUIPMENT_DETAIL_FIELDS = [
  'Dispositivo',
  'Fabricante / Marca',
  'No. Serie',
  'Modelo',
  'Rango de min',
  'Rango de max',
] as const;

/** Registro del sitio durante las condiciones ambientales (app de campo). */
const ENVIRONMENT_DETAIL_FIELDS = [
  'Tiempo de estabilización (Horas)',
  'Tiempo de estabilización (Minutos)',
  'Lugar de estabilización',
] as const;

type StageKey = (typeof STAGES)[number]['key'];

/** Etapa en la que el técnico captura cada entrada escalar. */
function stageOfScalar(key: string): StageKey {
  if (key === 'PuntoRep') return 'repetibilidad';
  if (key === 'PuntoEcc') return 'excentricidad';
  // La tabla de conversión se decide en el cierre, como en la app de campo.
  if (key === 'c_ku_e_w34') return 'resultados';
  const subprocess = subprocessOf(key);
  if (subprocess === 'ambiente') return 'ambiente';
  // Identificación: unidad, resolución, ΔT de convección.
  return 'identificacion';
}

/** En el original la unidad de los patrones ES la de la escala: se captura
 * una sola vez (como en la app de campo) y se refleja en ambas entradas. */
const MIRRORED_SCALARS: Record<string, string> = { UnidadEscala: 'UnidadPatron' };
const HIDDEN_SCALARS = new Set(['UnidadPatron']);

/** Etapa de cada bloque de captura. La composición de masas por punto se
 * captura junto a la linealidad, como en el flujo real del laboratorio. */
function stageOfBlock(name: string): StageKey {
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
  linealidad:
    'La fila 1 es el punto cero (sin carga). Capture indicación y lectura sin carga ' +
    'por fila, y debajo la composición de cada punto eligiendo los códigos del ' +
    'catálogo de patrones; la masa de referencia se calcula sola.',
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
  const search = Route.useSearch();
  const capture = useDefinitionCapture(versionId);
  const session = useSession();
  const definition = capture.definition.data;
  const [stage, setStage] = useState<StageKey>('identificacion');
  const generatePDF = useGenerateCertificatePDF(capture.run?.id ?? '');

  // Preselección de la app de campo: los selects no tienen opción vacía.
  useEffect(() => {
    if (!definition) return;
    const defaults: Array<[string, string]> = [
      ['UnidadEscala', 'kg'],
      ['PuntoRep', '1'],
      ['PuntoEcc', '1'],
    ];
    for (const [key, value] of defaults) {
      if ((capture.state.scalars[key] ?? '').trim() === '') {
        capture.setScalar(key, value);
        const mirrored = MIRRORED_SCALARS[key];
        if (mirrored) capture.setScalar(mirrored, value);
      }
    }
    // Solo al cargar la definición: después manda lo que elija el usuario.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [definition]);

  // «Continuar» desde Calibraciones: hidrata la captura con la sesión del
  // servidor (una sola vez; después manda el borrador local).
  const hydratedFrom = useRef('');
  useEffect(() => {
    const wanted = search.session ?? '';
    if (!wanted || hydratedFrom.current === wanted || capture.sessionId === wanted) return;
    hydratedFrom.current = wanted;
    void (async () => {
      const held = await import('@/lib/api-client').then(({ apiRequest }) =>
        apiRequest<import('@/features/methods/api/types').Session>(`/v1/sessions/${wanted}`),
      );
      capture.loadFromSession(held);
    })();
  }, [search.session, capture]);

  // Avanzar (o cambiar de etapa) = guardar en el servidor via la cola.
  const goToStage = (key: StageKey) => {
    setStage(key);
    void capture.syncStage();
  };

  const scalarsByStage = useMemo(() => {
    const groups = new Map<StageKey, Variable[]>();
    for (const variable of capture.scalarInputs) {
      if (HIDDEN_SCALARS.has(variable.key)) continue;
      const key = stageOfScalar(variable.key);
      groups.set(key, [...(groups.get(key) ?? []), variable]);
    }
    return groups;
  }, [capture.scalarInputs]);

  /** Escribe el escalar y su espejo (unidad de patrones = unidad de escala). */
  const setScalar = (key: string, value: string) => {
    capture.setScalar(key, value);
    const mirrored = MIRRORED_SCALARS[key];
    if (mirrored) capture.setScalar(mirrored, value);
  };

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
  const stageBlocks = capture.blocks.filter(({ block }) => stageOfBlock(block.name) === stage);
  // En «Puntos de calibración» la linealidad va primero, después la
  // composición de cada punto y al final los patrones en uso (empuje).
  // En «Puntos de calibración» el render es un componente dedicado (fila =
  // punto + composición + lecturas, como la toma de datos real); el resto de
  // etapas conserva la tabla genérica por bloque.
  const blocksInStage = stage === 'linealidad' ? [] : stageBlocks;
  const scalarsInStage = scalarsByStage.get(stage) ?? [];

  // Catálogo de clientes: elegir la empresa autocompleta la dirección.
  const clients = useQuery(clientsQuery).data?.items ?? [];
  const pickClient = (name: string) => {
    capture.setAdmin('client_name', name);
    const match = clients.find((client) => client.company_name === name && client.active);
    if (match && match.address) capture.setAdmin('client_address', match.address);
  };

  // Catálogo de patrones del método (masas y termohigrómetros, con estado).
  const patternCatalog = useQuery(patternsQuery(definition.method.code)).data?.items ?? [];
  const massPatterns = patternCatalog.filter((item) => item.equipment === 'Masa Patrón');
  const thermoPatterns = patternCatalog.filter((item) => item.equipment.startsWith('Termo'));

  // Catálogo de dispositivos del método (tabla tbl_dispositivos, si existe).
  const deviceCatalog = useMemo(() => {
    const table = definition.reference_tables.find((t) => t.name === 'tbl_dispositivos');
    return (table?.rows ?? [])
      .map((row) => (typeof row[0] === 'string' ? row[0] : ''))
      .filter((device) => device !== '');
  }, [definition.reference_tables]);

  // Masa nominal por código del catálogo (c2 código → c5 masa nominal en g):
  // alimenta la suma por punto y la «carga» de repetibilidad/excentricidad.
  const nominalByCode = useMemo(() => {
    const table = definition.reference_tables.find((t) => t.name === 'tblbd_patronmasa');
    const map = new Map<string, number>();
    for (const row of table?.rows ?? []) {
      if (typeof row[1] === 'string' && typeof row[4] === 'number') map.set(row[1], row[4]);
    }
    return map;
  }, [definition.reference_tables]);
  const pointNominal = (point: number): number | null => {
    const rows = capture.state.rows[`comp_punto_${point}`] ?? [];
    let sum = 0;
    let found = false;
    for (const row of rows) {
      const code = (row['codigo'] ?? '').trim();
      if (!code) continue;
      const nominal = nominalByCode.get(code);
      if (nominal === undefined) continue;
      sum += nominal;
      found = true;
    }
    return found ? sum : null;
  };

  // Catálogos para los selectores de códigos (datalist con aviso).
  const massCodes = useMemo(() => {
    const table = definition.reference_tables.find((t) => t.name === 'tblbd_patronmasa');
    return (table?.rows ?? [])
      .map((row) => (typeof row[1] === 'string' ? row[1] : ''))
      .filter((code) => code !== '');
  }, [definition.reference_tables]);
  const ambientCodes = useMemo(() => {
    const table = definition.reference_tables.find((t) => t.name === 'rng_bd_patron_c6_l10');
    return (table?.rows ?? [])
      .map((row) => (typeof row[0] === 'string' ? row[0] : ''))
      .filter((code) => code !== '');
  }, [definition.reference_tables]);

  // «Patrones en uso» (empuje) se deriva de las composiciones: códigos
  // distintos en orden de primera aparición. Nadie lo teclea a mano — así se
  // evita el defecto del libro (la lista DISTINCT que pierde códigos).
  const derivedPatternCodes = useMemo(() => {
    const codes: string[] = [];
    for (let point = 1; point <= 10; point += 1) {
      for (const row of capture.state.rows[`comp_punto_${point}`] ?? []) {
        const code = row['codigo'] ?? '';
        if (code.trim() !== '' && !codes.includes(code)) codes.push(code);
      }
    }
    return codes;
  }, [capture.state.rows]);
  const replaceBlockRows = capture.replaceBlockRows;
  useEffect(() => {
    if (!session.canOperate) return;
    const current = (capture.state.rows['empuje'] ?? [])
      .map((row) => row['codigo'] ?? '')
      .filter((code) => code.trim() !== '');
    if (JSON.stringify(current) !== JSON.stringify(derivedPatternCodes)) {
      replaceBlockRows('empuje', derivedPatternCodes.map((code) => ({ codigo: code })));
    }
  }, [derivedPatternCodes, capture.state.rows, replaceBlockRows, session.canOperate]);

  // El punto cero viene fijo de la plantilla del método: 0.0 / 0.0.
  const setCell = capture.setCell;
  useEffect(() => {
    if (!session.canOperate || stage !== 'linealidad') return;
    const zero = capture.state.rows['linealidad']?.[0] ?? {};
    if ((zero['indicacion'] ?? '') === '') setCell('linealidad', 0, 'indicacion', '0');
    if ((zero['sin_carga'] ?? '') === '') setCell('linealidad', 0, 'sin_carga', '0');
  }, [stage, capture.state.rows, setCell, session.canOperate]);

  // El formato del certificado se deriva de la unidad capturada (mapa del
  // sistema en producción); nadie lo elige a mano.
  const scaleUnit = capture.state.scalars['UnidadEscala'] ?? '';
  const defaultProfile = useMemo(
    () =>
      certificateProfileFor(
        scaleUnit,
        definition.certificate_profiles.map((candidate) => candidate.name),
      ),
    [definition.certificate_profiles, scaleUnit],
  );

  // Como en el cuaderno de campo real: las lecturas ambientales FINALES se
  // capturan al terminar las mediciones; hasta entonces van bloqueadas.
  const FINAL_ENVIRONMENT_KEYS = ['c_general_i7', 'c_general_i12', 'c_general_i17'];
  const measurementsDone = useMemo(() => {
    const hasData = (name: string) =>
      (capture.state.rows[name] ?? []).some((row) =>
        Object.values(row).some((value) => value.trim() !== ''),
      );
    return hasData('linealidad') && hasData('repetibilidad') && hasData('excentricidad');
  }, [capture.state.rows]);

  // Validaciones de identificación: avisan, no bloquean.
  const adminWarnings = useMemo(() => {
    const admin = capture.state.admin ?? {};
    const warnings: string[] = [];
    const min = Number(admin['Rango de min']);
    const max = Number(admin['Rango de max']);
    if (!((admin['Rango de min'] ?? '').trim()) || !((admin['Rango de max'] ?? '').trim())) {
      warnings.push('Los rangos de medida no deben estar vacíos.');
    } else if (Number.isFinite(min) && Number.isFinite(max) && min >= max) {
      warnings.push('El rango mínimo debe ser menor que el rango máximo.');
    }
    for (const field of ['Fecha de calibración', 'Próxima calibración'] as const) {
      const value = (admin[field] ?? '').trim();
      if (value !== '' && !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
        warnings.push(`«${field}» debe tener formato AAAA-MM-DD.`);
      }
    }
    return warnings;
  }, [capture.state.admin]);
  const WIZARD_LABELS: Record<string, string> = {
    UnidadEscala: 'Unidad de medida',
    c_ku_e_w34: 'Mostrar tabla de conversión',
  };
  const labelOf = (qualified: string, key: string) => {
    if (WIZARD_LABELS[qualified]) return WIZARD_LABELS[qualified]!;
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
          El borrador se guarda en este dispositivo y, con la referencia rellena, cada
          avance de etapa lo envía también al servidor (sin conexión queda en cola y se
          sincroniza solo).
        </p>
      </header>

      {/* Navegación por etapas */}
      <nav aria-label="Etapas" className="flex flex-wrap gap-1">
        {STAGES.map((item, index) => (
          <button
            key={item.key}
            type="button"
            onClick={() => goToStage(item.key)}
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
            <div className="space-y-4">
              <div>
                <h2 className="mb-2 text-sm font-semibold">Datos del certificado</h2>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  {(
                    [
                      ['client_name', 'Empresa'],
                      ['client_address', 'Dirección'],
                      ['reference', 'Referencia / código de servicio'],
                      ['certificate_number', 'Nº de certificado (provisional)'],
                      ['technician', 'Técnico'],
                    ] as const
                  ).map(([key, label]) => (
                    <div key={key} className="space-y-1.5">
                      <Label htmlFor={`adm-${key}`}>{label}</Label>
                      <Input
                        id={`adm-${key}`}
                        list={key === 'client_name' ? 'client-catalog' : undefined}
                        value={capture.state.admin?.[key] ?? ''}
                        onChange={(event) =>
                          key === 'client_name'
                            ? pickClient(event.target.value)
                            : capture.setAdmin(key, event.target.value)
                        }
                        disabled={!session.canOperate}
                      />
                      {key === 'client_name' ? (
                        <datalist id="client-catalog" aria-label="clientes registrados">
                          {clients
                            .filter((client) => client.active)
                            .map((client) => (
                              <option key={client.id} value={client.company_name}>
                                {client.company_name}
                              </option>
                            ))}
                        </datalist>
                      ) : null}
                    </div>
                  ))}
                  <div className="space-y-1.5">
                    <Label htmlFor="det-lugar">Lugar. calibración</Label>
                    <select
                      id="det-lugar"
                      className="border-input bg-background h-10 w-full rounded-md border px-3 text-sm"
                      value={capture.state.admin?.['Lugar de calibración'] ?? CALIBRATION_LOCATIONS[0]}
                      onChange={(event) => capture.setAdmin('Lugar de calibración', event.target.value)}
                      disabled={!session.canOperate}
                    >
                      {CALIBRATION_LOCATIONS.map((option) => (
                        <option key={option} value={option}>
                          {option}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>
              <div>
                <h2 className="mb-2 text-sm font-semibold">Información del equipo</h2>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  <div className="space-y-1.5">
                    <Label htmlFor="det-Dispositivo">Dispositivo</Label>
                    <Input
                      id="det-Dispositivo"
                      list="device-catalog"
                      value={capture.state.admin?.['Dispositivo'] ?? ''}
                      onChange={(event) => capture.setAdmin('Dispositivo', event.target.value)}
                      disabled={!session.canOperate}
                    />
                    <datalist id="device-catalog" aria-label="dispositivos del método">
                      {deviceCatalog.map((device) => (
                        <option key={device} value={device}>
                          {device}
                        </option>
                      ))}
                    </datalist>
                  </div>
                  {EQUIPMENT_DETAIL_FIELDS.filter((label) => label !== 'Dispositivo').map(
                    (label) => (
                      <div key={label} className="space-y-1.5">
                        <Label htmlFor={`det-${label}`}>{label}</Label>
                        <Input
                          id={`det-${label}`}
                          inputMode={label.startsWith('Rango') ? 'decimal' : 'text'}
                          value={capture.state.admin?.[label] ?? ''}
                          onChange={(event) => capture.setAdmin(label, event.target.value)}
                          disabled={!session.canOperate}
                        />
                      </div>
                    ),
                  )}
                  <div className="space-y-1.5">
                    <Label htmlFor="adm-instrument_code">Código</Label>
                    <Input
                      id="adm-instrument_code"
                      value={capture.state.admin?.['instrument_code'] ?? ''}
                      onChange={(event) => capture.setAdmin('instrument_code', event.target.value)}
                      disabled={!session.canOperate}
                    />
                  </div>
                </div>
              </div>
              {adminWarnings.length > 0 ? (
                <ul className="space-y-1 text-xs text-amber-700 dark:text-amber-400">
                  {adminWarnings.map((warning) => (
                    <li key={warning}>⚠ {warning}</li>
                  ))}
                </ul>
              ) : null}
            </div>
          ) : null}

          {stage === 'repetibilidad' || stage === 'excentricidad' ? (
            <p className="text-sm">
              {stage === 'repetibilidad' ? 'Carga Lrep. =' : 'Carga Le cc ='}{' '}
              <strong>
                {(() => {
                  const key = stage === 'repetibilidad' ? 'PuntoRep' : 'PuntoEcc';
                  const point = Number(capture.state.scalars[key] ?? '');
                  const nominal = Number.isFinite(point) && point >= 1 ? pointNominal(point) : null;
                  return nominal !== null ? `${nominal} g` : '— (elija el punto)';
                })()}
              </strong>
            </p>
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
                  {SCALAR_SELECTS[variable.key] ? (
                    <select
                      id={`in-${variable.key}`}
                      className="border-input bg-background h-10 w-full rounded-md border px-3 text-sm"
                      value={capture.state.scalars[variable.key] ?? ''}
                      onChange={(event) => setScalar(variable.key, event.target.value)}
                      disabled={!session.canOperate}
                    >
                      {SCALAR_SELECTS[variable.key]!.map((option) => (
                        <option key={option.label} value={option.value}>
                          {option.label}
                        </option>
                      ))}
                    </select>
                  ) : variable.key === 'c_general_i4' ? (
                    // Equipo utilizado: el termohigrómetro sale del catálogo
                    // de patrones; los inhabilitados se ven pero no se eligen.
                    <select
                      id="in-c_general_i4"
                      className="border-input bg-background h-10 w-full rounded-md border px-3 text-sm"
                      value={capture.state.scalars['c_general_i4'] ?? ''}
                      onChange={(event) => setScalar('c_general_i4', event.target.value)}
                      disabled={!session.canOperate}
                    >
                      <option value="">— elija el equipo —</option>
                      {(thermoPatterns.length > 0
                        ? thermoPatterns.map((item) => ({
                            key: item.id,
                            value: item.code,
                            label: `${item.code} — ${item.usage_type}`,
                            off: !item.active,
                          }))
                        : ambientCodes.map((code) => ({
                            key: code,
                            value: code,
                            label: code,
                            off: false,
                          }))
                      ).map((option) => (
                        <option key={option.key} value={option.value} disabled={option.off}>
                          {option.label}
                        </option>
                      ))}
                      {(capture.state.scalars['c_general_i4'] ?? '') !== '' &&
                      !patternCatalog.some(
                        (item) => item.code === capture.state.scalars['c_general_i4'],
                      ) &&
                      !ambientCodes.includes(capture.state.scalars['c_general_i4'] ?? '') ? (
                        <option value={capture.state.scalars['c_general_i4']}>
                          {capture.state.scalars['c_general_i4']} (histórico)
                        </option>
                      ) : null}
                    </select>
                  ) : (
                  <Input
                    id={`in-${variable.key}`}
                    inputMode={variable.data_type === 'text' ? 'text' : 'decimal'}
                    value={capture.state.scalars[variable.key] ?? ''}
                    onChange={(event) => setScalar(variable.key, event.target.value)}
                    disabled={
                      !session.canOperate ||
                      (FINAL_ENVIRONMENT_KEYS.includes(variable.key) && !measurementsDone)
                    }
                  />
                  )}
                  {FINAL_ENVIRONMENT_KEYS.includes(variable.key) && !measurementsDone ? (
                    <p className="text-muted-foreground text-xs">
                      Se captura al terminar las mediciones (excentricidad, repetibilidad y
                      puntos).
                    </p>
                  ) : null}
                  {variable.description ? (
                    <p className="text-muted-foreground text-xs">
                      {variable.description.split('. ').slice(1).join('. ')}
                    </p>
                  ) : null}
                </div>
              ))}
            </div>
          ) : null}

          {stage === 'ambiente' ? (
            <div>
              <h2 className="mb-2 text-sm font-semibold">Registro del sitio</h2>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {ENVIRONMENT_DETAIL_FIELDS.map((label) => (
                  <div key={label} className="space-y-1.5">
                    <Label htmlFor={`det-${label}`}>{label}</Label>
                    <Input
                      id={`det-${label}`}
                      inputMode={label.includes('(') ? 'numeric' : 'text'}
                      value={capture.state.admin?.[label] ?? ''}
                      onChange={(event) => capture.setAdmin(label, event.target.value)}
                      disabled={!session.canOperate}
                    />
                  </div>
                ))}
              </div>
            </div>
          ) : null}

          {stage === 'linealidad' ? (
            <div className="space-y-3">
              <LinearityPoints
                rows={capture.state.rows['linealidad'] ?? []}
                compositions={Array.from(
                  { length: 10 },
                  (_, index) => capture.state.rows[`comp_punto_${index + 1}`] ?? [],
                )}
                massPatterns={massPatterns}
                knownCodes={new Set(massCodes)}
                nominalOf={pointNominal}
                onCell={(row, column, value) =>
                  capture.setCell('linealidad', row, column, value)
                }
                onCompositionCode={(point, index, value) =>
                  capture.setCell(`comp_punto_${point}`, index, 'codigo', value)
                }
                onAddComposition={(point) => capture.addRow(`comp_punto_${point}`)}
                onRemoveComposition={(point, index) =>
                  capture.removeRow(`comp_punto_${point}`, index)
                }
                onClearPoint={(point) => {
                  capture.setCell('linealidad', point, 'indicacion', '');
                  capture.setCell('linealidad', point, 'sin_carga', '');
                  capture.replaceBlockRows(`comp_punto_${point}`, []);
                }}
                disabled={!session.canOperate}
              />
              <div className="border-border rounded-md border p-3">
                <h3 className="text-sm font-semibold">
                  Patrones en uso (para el empuje del aire)
                </h3>
                <p className="text-muted-foreground mb-1 text-xs">
                  Se deriva de las composiciones: códigos distintos en orden de aparición.
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {derivedPatternCodes.map((code) => (
                    <Badge key={code} variant="secondary">
                      {code}
                    </Badge>
                  ))}
                  {derivedPatternCodes.length === 0 ? (
                    <span className="text-muted-foreground text-xs">
                      Aún sin masas elegidas.
                    </span>
                  ) : null}
                </div>
              </div>
            </div>
          ) : null}

          {blocksInStage.map(({ block, columns, fixedGrid }) => {
            const isComposition = block.name.startsWith('comp_punto_') || block.name === 'empuje';
            const title =
              block.name === 'empuje'
                ? 'Patrones en uso (para el empuje del aire)'
                : block.name.startsWith('comp_punto_')
                  ? `Composición del punto ${block.name.replace('comp_punto_', '')}`
                  : STAGES[stageIndex]!.title;
            const hasData = (capture.state.rows[block.name] ?? []).some((row) =>
              Object.values(row).some((value) => value.trim() !== ''),
            );
            const table = (
              <BlockCaptureTable
                block={block}
                columns={columns}
                labelOf={labelOf}
                rows={capture.state.rows[block.name] ?? []}
                rowLabels={block.name === 'excentricidad' ? ECCENTRICITY_POSITIONS : undefined}
                codeOptions={
                  isComposition
                    ? (columnKey) => (columnKey === 'codigo' ? massCodes : null)
                    : undefined
                }
                fixedGrid={fixedGrid}
                onCell={(row, column, value) => capture.setCell(block.name, row, column, value)}
                onAddRow={() => capture.addRow(block.name)}
                onRemoveRow={(row) => capture.removeRow(block.name, row)}
                disabled={!session.canOperate}
              />
            );
            if (isComposition) {
              const pointNumber = Number(block.name.replace('comp_punto_', ''));
              const nominal = Number.isFinite(pointNumber) ? pointNominal(pointNumber) : null;
              return (
                <details key={block.name} open={hasData} className="border-border rounded-md border p-2">
                  <summary className="cursor-pointer text-sm font-semibold">
                    {title}{' '}
                    <Badge variant="outline">
                      {fixedGrid ? `${block.min_rows} filas` : 'filas según patrones'}
                    </Badge>
                    {nominal !== null ? (
                      <Badge variant="secondary" className="ml-1">Σ masa nominal: {nominal} g</Badge>
                    ) : null}
                  </summary>
                  <div className="mt-2 space-y-2">
                    {pointNumber > 1 && session.canOperate ? (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() =>
                          capture.copyBlockRows(`comp_punto_${pointNumber - 1}`, block.name)
                        }
                      >
                        Copiar calibración anterior
                      </Button>
                    ) : null}
                    {table}
                  </div>
                </details>
              );
            }
            return (
              <section key={block.name} className="space-y-2">
                <h2 className="flex items-center gap-2 text-sm font-semibold">
                  {title}
                  <Badge variant="outline">
                    {fixedGrid ? `${block.min_rows} filas` : 'filas según patrones'}
                  </Badge>
                </h2>
                {table}
              </section>
            );
          })}

          {stage === 'resultados' ? (
            <div className="space-y-4">
              <div>
                <h2 className="mb-2 text-sm font-semibold">Cierre (descripción de patrones)</h2>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  <div className="space-y-1.5 sm:col-span-2 lg:col-span-3">
                    <Label htmlFor="det-Observaciones">Observaciones</Label>
                    <textarea
                      id="det-Observaciones"
                      rows={4}
                      className="border-input bg-background w-full rounded-md border px-3 py-2 text-sm"
                      value={capture.state.admin?.['Observaciones'] ?? ''}
                      onChange={(event) => capture.setAdmin('Observaciones', event.target.value)}
                      disabled={!session.canOperate}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="det-fecha-cal">Fecha de calibración</Label>
                    <Input
                      id="det-fecha-cal"
                      type="date"
                      value={capture.state.admin?.['Fecha de calibración'] ?? ''}
                      onChange={(event) => capture.setAdmin('Fecha de calibración', event.target.value)}
                      disabled={!session.canOperate}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="det-fecha-next">Próxima calibración</Label>
                    <Input
                      id="det-fecha-next"
                      type="date"
                      value={capture.state.admin?.['Próxima calibración'] ?? ''}
                      onChange={(event) => capture.setAdmin('Próxima calibración', event.target.value)}
                      disabled={!session.canOperate}
                    />
                  </div>
                  <label className="flex items-center gap-2 pt-6 text-sm" htmlFor="det-acreditado">
                    <input
                      id="det-acreditado"
                      type="checkbox"
                      className="size-4"
                      checked={(capture.state.admin?.['Acreditado'] ?? '') === 'Sí'}
                      onChange={(event) =>
                        capture.setAdmin('Acreditado', event.target.checked ? 'Sí' : 'No')
                      }
                      disabled={!session.canOperate}
                    />
                    ¿Equipo acreditado?
                  </label>
                </div>
              </div>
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
                  {definition.certificate_profiles.length > 0 ? (
                    <div className="border-border space-y-2 rounded-md border p-3">
                      <p className="text-sm font-medium">Certificado (borrador)</p>
                      <p className="text-muted-foreground text-xs">
                        Formato <span className="font-mono">{defaultProfile}</span>{' '}
                        {certificateProfileReason(scaleUnit)}; la tabla de conversión aparece
                        solo si la pidió en el cierre.
                      </p>
                      <div className="flex flex-wrap items-center gap-2">
                        <Button
                          size="sm"
                          onClick={() => generatePDF.mutate(defaultProfile)}
                          disabled={generatePDF.isPending}
                        >
                          <FileText aria-hidden />
                          {generatePDF.isPending ? 'Generando…' : 'Generar certificado (PDF)'}
                        </Button>
                      </div>
                      {generatePDF.isError ? (
                        <p className="text-destructive text-xs">{String(generatePDF.error)}</p>
                      ) : null}
                      {generatePDF.data ? (
                        <p className="text-sm">
                          <a
                            className="text-primary underline"
                            href={`/api/v1/certificate-drafts/${generatePDF.data.id}/pdf`}
                            target="_blank"
                            rel="noreferrer"
                          >
                            Descargar el PDF
                          </a>{' '}
                          <span className="text-muted-foreground text-xs">
                            sha256 {generatePDF.data.pdf_sha256.slice(0, 16)}… · BORRADOR sin
                            validez oficial
                          </span>
                        </p>
                      ) : null}
                    </div>
                  ) : (
                    <p className="text-muted-foreground text-xs">
                      Esta versión no tiene formatos de certificado configurados.
                    </p>
                  )}
                  {capture.sessionId && capture.run.status === 'ok' ? (
                    <div className="border-border rounded-md border border-dashed p-3 text-sm">
                      {capture.reviewedSession ? (
                        <p>
                          <Badge variant="success">revisada</Badge>{' '}
                          Nº asignado:{' '}
                          <strong>{capture.reviewedSession.certificate_number}</strong>{' '}
                          <span className="text-muted-foreground text-xs">
                            (borrador; la emisión oficial corresponde a Metrocal)
                          </span>
                        </p>
                      ) : session.canConfigure ? (
                        <div className="flex flex-wrap items-center gap-2">
                          <Button size="sm" onClick={() => void capture.review()}>
                            Marcar revisada y asignar número
                          </Button>
                          <span className="text-muted-foreground text-xs">
                            Revisión del metrólogo: sella la sesión y asigna el número de la
                            serie anual (sigue siendo borrador).
                          </span>
                        </div>
                      ) : (
                        <p className="text-muted-foreground text-xs">
                          La revisión y la asignación de número corresponden al metrólogo.
                        </p>
                      )}
                    </div>
                  ) : null}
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
          onClick={() => goToStage(STAGES[stageIndex - 1]!.key)}
        >
          <ArrowLeft aria-hidden />
          Anterior
        </Button>
        <Button
          variant="outline"
          disabled={stageIndex === STAGES.length - 1}
          onClick={() => goToStage(STAGES[stageIndex + 1]!.key)}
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
