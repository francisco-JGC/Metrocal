import { createFileRoute, Link } from '@tanstack/react-router';
import { Eraser, Play } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { definitionQuery } from '@/features/methods/api/methods.queries';
import { BlockCaptureTable } from '@/features/calibration/components/block-capture-table';
import { PointResults } from '@/features/calibration/components/point-results';
import { useDefinitionCapture } from '@/features/calibration/hooks/use-definition-capture';
import { DynamicForm } from '@/features/forms/components/dynamic-form';
import { useSession } from '@/features/auth/hooks/use-session';
import { TraceView } from '@/features/audit/components/trace-view';

export const Route = createFileRoute('/calibrate/$versionId')({
  loader: ({ context, params }) =>
    context.queryClient.ensureQueryData(definitionQuery(params.versionId)),
  component: CalibratePage,
});

/**
 * Captura de una calibración dirigida por la definición del método: por
 * secciones, apta para teléfono (tablas con desplazamiento horizontal,
 * teclado numérico, autoguardado local) y sin acceso a los resultados
 * calculados. Solo compone; la lógica vive en `useDefinitionCapture`.
 */
function CalibratePage() {
  const { versionId } = Route.useParams();
  const capture = useDefinitionCapture(versionId);
  const session = useSession();
  const definition = capture.definition.data;

  if (!definition) return <p className="text-muted-foreground text-sm">Cargando…</p>;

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
        <p className="text-muted-foreground text-sm">
          Solo se capturan las entradas legítimas del método: todo lo demás se
          calcula. El borrador se guarda automáticamente en este dispositivo.
        </p>
      </header>

      <Card>
        <CardHeader>
          <CardTitle>Identificación de la calibración</CardTitle>
          <CardDescription>
            Con referencia rellena se crea una calibración real (sesión persistida) y el
            certificado imprimirá estos datos. Vacía, es una prueba de laboratorio.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {(
              [
                ['reference', 'Referencia'],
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
        </CardContent>
      </Card>

      {definition.sections.length > 0 ? (
        // Formulario configurado por el diseñador: se renderiza tal cual.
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
              disabled={!session.canOperate}
            />
          </CardContent>
        </Card>
      ) : null}

      {definition.sections.length > 0 ? null : (
      <Card>
        <CardHeader>
          <CardTitle>Instrumento y condiciones</CardTitle>
          <CardDescription>
            Datos del instrumento, selección de puntos y condiciones ambientales.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {capture.scalarInputs.map((variable) => (
              <div key={variable.key} className="space-y-1.5">
                <Label htmlFor={`in-${variable.key}`}>
                  {variable.key}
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
                  <p className="text-muted-foreground text-xs">{variable.description}</p>
                ) : null}
              </div>
            ))}
          </div>
        </CardContent>
      </Card>

      )}

      {definition.sections.length > 0 ? null : capture.blocks.map(({ block, columns, fixedGrid }) => (
        <Card key={block.name}>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              {block.name}
              <Badge variant="outline">
                {fixedGrid ? `${block.min_rows} filas` : `hasta ${block.max_rows ?? '∞'} filas`}
              </Badge>
            </CardTitle>
            {block.description ? (
              <CardDescription>{block.description}</CardDescription>
            ) : null}
          </CardHeader>
          <CardContent>
            <BlockCaptureTable
              block={block}
              columns={columns}
              rows={capture.state.rows[block.name] ?? []}
              fixedGrid={fixedGrid}
              onCell={(row, column, value) => capture.setCell(block.name, row, column, value)}
              onAddRow={() => capture.addRow(block.name)}
              onRemoveRow={(row) => capture.removeRow(block.name, row)}
              disabled={!session.canOperate}
            />
          </CardContent>
        </Card>
      ))}

      <div className="bg-background sticky bottom-16 flex flex-wrap gap-2 py-2 sm:bottom-0">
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
        <div className="space-y-5">
          <p className="text-sm">
            Ejecución <span className="font-mono">{capture.run.id.slice(0, 8)}</span> ·{' '}
            <Badge variant={capture.run.status === 'ok' ? 'success' : 'destructive'}>
              {capture.run.status}
            </Badge>
          </p>
          {capture.run.status === 'ok' ? <PointResults run={capture.run} /> : null}
          {capture.run.trace ? <TraceView run={capture.run} /> : null}
        </div>
      ) : null}
    </div>
  );
}
