import { createFileRoute } from '@tanstack/react-router';
import { Check, Save, Send } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { MeasurementInput } from '@/features/methods/components/measurement-input';
import { ResultList } from '@/features/methods/components/result-list';
import { useCaptureSession } from '@/features/calibration/hooks/use-capture-session';

export const Route = createFileRoute('/capture/$sessionId')({
  component: CapturePage,
});

/**
 * Captura de mediciones en campo. Mobile first.
 *
 * El formulario se genera desde la configuración de la versión: no hay una
 * pantalla programada a mano para cada método.
 */
function CapturePage() {
  const { sessionId } = Route.useParams();
  const capture = useCaptureSession(sessionId);
  const session = capture.session.data;
  const definition = capture.definition.data;

  if (!session || !definition) {
    return <p className="text-muted-foreground text-sm">Cargando la sesión…</p>;
  }

  return (
    <div className="mx-auto max-w-xl space-y-4">
      <header className="space-y-1">
        <h1 className="text-lg font-semibold">{session.reference}</h1>
        <p className="text-muted-foreground text-sm">
          {definition.method.code} · {definition.version.label}
        </p>
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <Badge variant="outline">{session.status}</Badge>
          <span className="text-muted-foreground">
            {capture.capturedCount} de {capture.totalCount} mediciones capturadas
          </span>
          {capture.savedAt ? (
            <span className="text-success inline-flex items-center gap-1">
              <Check aria-hidden className="size-3" /> guardado {capture.savedAt}
            </span>
          ) : null}
        </div>
      </header>

      <progress
        className="h-1.5 w-full"
        value={capture.capturedCount}
        max={Math.max(1, capture.totalCount)}
        aria-label="Progreso de captura"
      >
        {capture.capturedCount} de {capture.totalCount}
      </progress>

      <Card>
        <CardHeader>
          <CardTitle>Mediciones</CardTitle>
          <CardDescription>
            Deje en blanco lo que no se midió: se registra como ausente, no como cero.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {capture.inputVariables.map((variable) => (
            <MeasurementInput
              key={variable.key}
              variable={variable}
              size="touch"
              value={capture.rawValues[variable.key] ?? ''}
              onChange={(value) => capture.setValue(variable.key, value)}
              onBlur={capture.saveDraft}
            />
          ))}
        </CardContent>
      </Card>

      <div className="flex gap-2">
        <Button
          variant="outline"
          className="flex-1"
          onClick={capture.saveDraft}
          disabled={capture.saving}
        >
          <Save aria-hidden />
          Guardar borrador
        </Button>
        <Button className="flex-1" onClick={() => capture.execute()} disabled={capture.executing}>
          <Send aria-hidden />
          {capture.executing ? 'Calculando…' : 'Calcular'}
        </Button>
      </div>

      {capture.run ? (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center justify-between gap-2">
              Resultados
              <Badge variant={capture.run.status === 'ok' ? 'success' : 'destructive'}>
                {capture.run.status}
              </Badge>
            </CardTitle>
            <CardDescription>
              Resultados preliminares. Ningún método está aprobado: no constituyen un certificado.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {capture.run.status === 'ok' ? (
              <ResultList
                values={capture.run.results}
                provisional={capture.run.provisional ?? []}
                layout="list"
              />
            ) : (
              <pre className="bg-muted/40 overflow-x-auto rounded-md p-3 text-xs">
                {JSON.stringify(capture.run.error_detail, null, 2)}
              </pre>
            )}
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}
