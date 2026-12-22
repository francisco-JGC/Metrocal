import { useQuery } from '@tanstack/react-query';
import { AlertTriangle, CheckCircle2, Loader2, XCircle } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { readinessQuery } from '../api/health.queries';
import { t } from '@/i18n/es';

const statusVariant = {
  ok: 'success',
  degraded: 'warning',
  down: 'destructive',
} as const;

const statusIcon = {
  ok: CheckCircle2,
  degraded: AlertTriangle,
  down: XCircle,
} as const;

/**
 * Verificacion extremo a extremo de la fase 0:
 * navegador -> API de Go -> PostgreSQL y motor de calculo en Rust.
 */
export function SystemStatus() {
  const { data, isPending, isError, error } = useQuery(readinessQuery);

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t.system.title}</CardTitle>
        <CardDescription>{t.system.description}</CardDescription>
      </CardHeader>
      <CardContent>
        {isPending ? (
          <p className="text-muted-foreground flex items-center gap-2 text-sm">
            <Loader2 aria-hidden className="animate-spin" />
            {t.system.loading}
          </p>
        ) : isError ? (
          <p role="alert" className="text-destructive text-sm">
            {t.system.unreachable} {error instanceof Error ? error.message : ''}
          </p>
        ) : (
          <dl className="divide-border divide-y">
            <div className="flex items-center justify-between gap-4 py-2">
              <dt className="text-sm font-medium">
                {data.service}
                <span className="text-muted-foreground ml-2 font-mono text-xs">{data.version}</span>
              </dt>
              <dd>
                <Badge variant={statusVariant[data.status]}>{t.status[data.status]}</Badge>
              </dd>
            </div>
            {Object.entries(data.checks).map(([name, check]) => {
              const Icon = statusIcon[check.status];
              return (
                <div key={name} className="flex items-center justify-between gap-4 py-2">
                  <dt className="flex items-center gap-2 text-sm">
                    <Icon aria-hidden className="size-4" />
                    <span>{name}</span>
                    {check.detail ? (
                      <span className="text-muted-foreground text-xs">{check.detail}</span>
                    ) : null}
                  </dt>
                  <dd className="flex items-center gap-2">
                    {typeof check.latency_ms === 'number' ? (
                      <span className="text-muted-foreground tabular text-xs">
                        {check.latency_ms.toFixed(0)} ms
                      </span>
                    ) : null}
                    <Badge variant={statusVariant[check.status]}>{t.status[check.status]}</Badge>
                  </dd>
                </div>
              );
            })}
          </dl>
        )}
      </CardContent>
    </Card>
  );
}
