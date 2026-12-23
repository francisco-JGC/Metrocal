import { AlertTriangle, CheckCircle2 } from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import type { ValidationReport as Report } from '../api/types';

export interface ValidationReportProps {
  report: Report;
}

/** Informe de compilación devuelto por el motor de cálculo. */
export function ValidationReport({ report }: ValidationReportProps) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-sm">
          {report.valid ? (
            <CheckCircle2 aria-hidden className="text-success size-4" />
          ) : (
            <AlertTriangle aria-hidden className="text-destructive size-4" />
          )}
          {report.valid ? 'Definición válida' : 'La definición no compila'}
        </CardTitle>
        <CardDescription>
          Motor {report.versions['engine']} · núcleo {report.versions['core']} · funciones{' '}
          {report.versions['functions']}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-2 text-sm">
        {report.valid ? (
          <>
            <p>
              <span className="text-muted-foreground">Orden de ejecución: </span>
              <span className="font-mono text-xs">{report.execution_order.join(' → ')}</span>
            </p>
            <p>
              <span className="text-muted-foreground">Entradas obligatorias: </span>
              <span className="font-mono text-xs">
                {report.required_inputs.join(', ') || 'ninguna'}
              </span>
            </p>
          </>
        ) : (
          <ul className="text-destructive space-y-1">
            {report.errors.map((error) => (
              <li key={JSON.stringify(error)} className="font-mono text-xs">
                {JSON.stringify(error)}
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
