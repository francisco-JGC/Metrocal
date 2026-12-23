import { useState } from 'react';
import { createFileRoute, Link } from '@tanstack/react-router';
import { useQuery } from '@tanstack/react-query';
import { ClipboardList, Printer } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import {
  methodsQuery,
  sessionsQuery,
  versionsQuery,
} from '@/features/methods/api/methods.queries';

export const Route = createFileRoute('/calibrations')({
  component: CalibrationsPage,
});

/** Estado de una sesión, en el idioma del laboratorio. */
export const SESSION_STATUS: Record<string, { label: string; variant: 'secondary' | 'outline' | 'success' | 'warning' }> = {
  draft: { label: 'borrador', variant: 'outline' },
  captured: { label: 'capturada', variant: 'secondary' },
  calculated: { label: 'calculada', variant: 'warning' },
  in_review: { label: 'en revisión', variant: 'warning' },
  approved: { label: 'revisada', variant: 'success' },
};

/**
 * Calibraciones: el trabajo diario. Empezar una calibración con un método y
 * ver las sesiones reales con su estado. Nada de versiones, variables ni
 * motores: eso vive en Configuración.
 */
function CalibrationsPage() {
  const sessions = useQuery(sessionsQuery).data?.items ?? [];
  const methods = useQuery(methodsQuery).data?.items ?? [];

  return (
    <div className="space-y-5">
      <header className="space-y-1">
        <h1 className="text-lg font-semibold">Calibraciones</h1>
        <p className="text-muted-foreground text-sm">
          Empiece una calibración, siga las que están en curso y lleve las calculadas a
          revisión y certificado.
        </p>
      </header>

      <Card>
        <CardHeader>
          <CardTitle>Nueva calibración</CardTitle>
          <CardDescription>
            Elija el método: el asistente lo guía paso a paso en el orden del laboratorio y
            al final procesa y genera el certificado (borrador).
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap gap-3">
          {methods.map((method) => (
            <StartCalibration key={method.code} code={method.code} name={method.name} />
          ))}
          {methods.length === 0 ? (
            <p className="text-muted-foreground text-sm">
              No hay métodos configurados todavía (Configuración → Métodos de cálculo).
            </p>
          ) : null}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Calibraciones registradas</CardTitle>
          <CardDescription>
            {sessions.length === 0
              ? 'Aún no hay calibraciones: empiece una arriba.'
              : `${sessions.length} sesiones, de la más reciente a la más antigua.`}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <ul className="divide-border divide-y">
            {sessions.map((item) => {
              const status = SESSION_STATUS[item.status] ?? {
                label: item.status,
                variant: 'outline' as const,
              };
              return (
                <li key={item.id} className="flex flex-wrap items-center gap-3 py-2 text-sm">
                  <div className="min-w-48 flex-1">
                    <p className="font-medium">{item.reference}</p>
                    <p className="text-muted-foreground text-xs">
                      {item.client_name || 'sin cliente'} · {item.instrument_code || 'sin equipo'}{' '}
                      · {new Date(item.created_at).toLocaleDateString('es-NI')}
                    </p>
                  </div>
                  {item.certificate_number ? (
                    <span className="font-mono text-xs">{item.certificate_number}</span>
                  ) : null}
                  <Badge variant={status.variant}>{status.label}</Badge>
                  {['draft', 'captured'].includes(item.status) ? (
                    <Button size="sm" asChild>
                      <Link
                        to="/calibrate/$versionId"
                        params={{ versionId: item.version_id }}
                        search={{ session: item.id }}
                      >
                        Continuar
                      </Link>
                    </Button>
                  ) : null}
                  <Button size="sm" variant="outline" asChild>
                    <Link to="/certificates" search={{ session: item.id }}>
                      Certificado
                    </Link>
                  </Button>
                </li>
              );
            })}
          </ul>
        </CardContent>
      </Card>
    </div>
  );
}

/** Botón de inicio por método: abre el asistente con la versión más reciente. */
function StartCalibration({ code, name }: { code: string; name: string }) {
  const [wanted, setWanted] = useState(false);
  const versions = useQuery({ ...versionsQuery(code), enabled: wanted || true });
  const latest = versions.data?.items[0];
  return (
    <div className="border-border flex flex-col gap-2 rounded-md border p-3">
      <p className="text-sm font-medium">{name}</p>
      <p className="text-muted-foreground font-mono text-xs">{code}</p>
      <div className="flex gap-2">
        <Button size="sm" asChild disabled={!latest} onClick={() => setWanted(true)}>
          <Link to="/calibrate/$versionId" params={{ versionId: latest?.id ?? '' }}>
            <ClipboardList aria-hidden />
            Calibrar
          </Link>
        </Button>
        {latest ? (
          <Button size="sm" variant="outline" asChild>
            <Link to="/annotation/$versionId" params={{ versionId: latest.id }}>
              <Printer aria-hidden />
              Hoja de campo
            </Link>
          </Button>
        ) : null}
      </div>
    </div>
  );
}
