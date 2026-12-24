import { createFileRoute, Link } from '@tanstack/react-router';
import { useQuery } from '@tanstack/react-query';
import { Printer } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { definitionQuery } from '@/features/methods/api/methods.queries';
import { patternsQuery } from '@/features/patterns/api/patterns.queries';

export const Route = createFileRoute('/annotation/$versionId')({
  loader: ({ context, params }) =>
    context.queryClient.ensureQueryData(definitionQuery(params.versionId)),
  component: AnnotationPage,
});

const IDENTIFICATION_FIELDS = [
  'Referencia / código de servicio',
  'Fecha de calibración',
  'Dispositivo',
  'Fabricante / Marca',
  'No. Serie',
  'Modelo',
  'Rango de min / max',
  'Unidad de medida',
  'Resolución',
  'Código',
  'Lugar. calibración',
  'Empresa',
];

const ECCENTRICITY_POSITIONS = ['Centro', 'Frente', 'Atrás', 'Izquierda', 'Derecha'];

/**
 * Hoja de anotación de campo: el formulario EN BLANCO que el técnico imprime
 * y llena a mano durante la calibración, con las mismas pruebas y el mismo
 * orden del asistente. Solo papel: no captura ni calcula nada.
 */
function AnnotationPage() {
  const { versionId } = Route.useParams();
  const definition = useQuery(definitionQuery(versionId)).data;
  // Equipos ambientales activos del catálogo: pocos y conocidos, van
  // precargados como en la hoja del sistema de referencia.
  const patterns = useQuery(patternsQuery(definition?.method.code ?? '')).data?.items ?? [];
  const ambientEquipment = patterns.filter(
    (item) => item.active && item.equipment.startsWith('Termo'),
  );
  if (!definition) return <p className="text-muted-foreground text-sm">Cargando…</p>;

  const blank = (width: string) => (
    <span
      className="inline-block border-b border-dotted border-neutral-500"
      style={{ width }}
    >
      &nbsp;
    </span>
  );

  return (
    <div className="mx-auto max-w-3xl space-y-4 print:max-w-none">
      <div className="flex items-center justify-between print:hidden">
        <Link
          to="/versions/$id"
          params={{ id: versionId }}
          className="text-muted-foreground text-xs hover:underline"
        >
          ← {definition.method.code} · {definition.version.label}
        </Link>
        <Button size="sm" onClick={() => window.print()}>
          <Printer aria-hidden /> Imprimir
        </Button>
      </div>

      {/* Cabecera del formato FA del laboratorio: tres celdas (empresa ·
          nombre y título · código). Sin logo: el membrete es de la emisión
          oficial. */}
      <header className="flex items-stretch text-center text-sm">
        <div className="border-border flex w-44 flex-col items-center justify-center border p-2">
          <span className="text-xs leading-tight">
            Metrología Consultores de Nicaragua S.A.
          </span>
        </div>
        <div className="border-border flex-1 border border-l-0 p-2">
          <p className="text-sm font-semibold">Nombre: FA</p>
          <h1 className="text-base font-bold leading-tight">
            Hoja de Anotación de Resultados de Calibración (Calibración fuera del Alcance de
            Acreditación)
          </h1>
        </div>
        <div className="border-border flex w-44 flex-col items-center justify-center border border-l-0 p-2 text-xs">
          <span>Código:</span>
          <span>No Aplica (NA)</span>
        </div>
      </header>
      <p className="text-center text-sm">
        Método: {definition.method.code} — {definition.method.name}
      </p>
      <p className="text-muted-foreground text-center text-xs print:hidden">
        Documento de campo para registro manual; los datos se transcriben después a la
        plataforma. No es un certificado.
      </p>

      <section>
        <h2 className="mb-1 text-sm font-bold">1. Identificación</h2>
        <div className="grid grid-cols-1 gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
          {IDENTIFICATION_FIELDS.map((field) => (
            <p key={field}>
              {field}: {blank('55%')}
            </p>
          ))}
        </div>
      </section>

      <section>
        <h2 className="mb-1 text-sm font-bold">2. Condiciones ambientales</h2>
        <div className="grid grid-cols-1 gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
          <p>Equipo utilizado (código): {blank('35%')}</p>
          <p>Lugar de estabilización: {blank('35%')}</p>
          <p>Tiempo de estabilización (horas / minutos): {blank('12%')} / {blank('12%')}</p>
          <p>Temperatura inicial / final (°C): {blank('18%')} / {blank('18%')}</p>
          <p>Humedad inicial / final (%): {blank('18%')} / {blank('18%')}</p>
          <p>Presión inicial / final (hPa): {blank('18%')} / {blank('18%')}</p>
        </div>
      </section>

      <AnnotationTable
        title="3. Excentricidad"
        head={['Posición', 'Indicación', 'Sin carga', 'Observaciones']}
        rows={ECCENTRICITY_POSITIONS.map((position) => [position, '', '', ''])}
        note="Punto / carga utilizada: ____________"
      />

      <AnnotationTable
        title="4. Repetibilidad"
        head={['Medición', 'Indicación', 'Sin carga', 'Observaciones']}
        rows={[1, 2, 3, 4, 5].map((index) => [String(index), '', '', ''])}
        note="Punto / carga utilizada: ____________"
      />

      <AnnotationTable
        title="5. Puntos de calibración (linealidad)"
        head={['Punto', 'Composición (códigos de patrón)', 'Indicación', 'Sin carga']}
        rows={Array.from({ length: 10 }, (_, index) => [String(index + 1), '', '', ''])}
      />

      <AnnotationTable
        title="6. Patrones utilizados"
        head={['Descripción', 'Código', 'Observaciones']}
        rows={[
          // Equipos ambientales activos, precargados del catálogo (como la
          // hoja del sistema de referencia); las masas se anotan en campo.
          ...ambientEquipment.map((item) => [
            `${item.equipment} ${item.brand}`.trim(),
            item.code,
            '',
          ]),
          ...Array.from({ length: 6 }, () => ['', '', '']),
        ]}
      />

      <section>
        <h2 className="mb-1 text-sm font-bold">7. Observaciones generales</h2>
        <div className="border-border h-24 border" />
      </section>

      <footer className="grid grid-cols-2 gap-8 pt-6 text-center text-sm">
        <p className="border-t border-neutral-500 pt-1">Técnico responsable</p>
        <p className="border-t border-neutral-500 pt-1">Fecha</p>
      </footer>
      <p className="text-muted-foreground pt-2 text-right text-xs">
        Formato de referencia: FA, versión 1 aprobada el 2019-05-25 · impreso desde la
        plataforma Metrocal (borrador, sin valor de formato aprobado).
      </p>
    </div>
  );
}

function AnnotationTable({
  title,
  head,
  rows,
  note,
}: {
  title: string;
  head: string[];
  rows: string[][];
  note?: string;
}) {
  return (
    <section>
      <h2 className="mb-1 text-sm font-bold">{title}</h2>
      {note ? <p className="mb-1 text-sm">{note}</p> : null}
      <table className="w-full border-collapse text-sm">
        <thead>
          <tr>
            {head.map((label) => (
              <th key={label} className="border-border border bg-neutral-100 px-2 py-1 text-left dark:bg-neutral-800">
                {label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, rowIndex) => (
            // Filas de papel sin identidad: el índice es la clave natural.
            // eslint-disable-next-line react/no-array-index-key
            <tr key={rowIndex}>
              {row.map((cell, cellIndex) => (
                // eslint-disable-next-line react/no-array-index-key
                <td key={cellIndex} className="border-border h-8 border px-2 py-1">
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
