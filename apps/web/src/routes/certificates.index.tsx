import { useMemo, useState } from 'react';
import { createFileRoute, Link } from '@tanstack/react-router';
import { useQuery } from '@tanstack/react-query';
import { CheckCircle2, FileText } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import {
  definitionQuery,
  sessionRunsQuery,
  sessionsQuery,
  useGenerateCertificatePDF,
  useReviewSession,
} from '@/features/methods/api/methods.queries';
import { useSession } from '@/features/auth/hooks/use-session';
import { SESSION_STATUS } from './calibrations';
import { savingToast } from '@/lib/feedback';
import type { Session } from '@/features/methods/api/types';

interface CertificatesSearch {
  session?: string;
}

export const Route = createFileRoute('/certificates/')({
  validateSearch: (search: Record<string, unknown>): CertificatesSearch =>
    typeof search['session'] === 'string' ? { session: search['session'] } : {},
  component: CertificatesPage,
});

/**
 * Certificados: las calibraciones procesadas, listas para previsualizar,
 * revisar (metrólogo) y descargar en PDF. Todo documento es BORRADOR hasta
 * que Metrocal apruebe el método y autorice la emisión oficial.
 */
function CertificatesPage() {
  const search = Route.useSearch();
  const auth = useSession();
  const sessionsData = useQuery(sessionsQuery).data;
  const [selectedId, setSelectedId] = useState(search.session ?? '');

  const relevant = useMemo(
    () =>
      (sessionsData?.items ?? []).filter((item) =>
        ['captured', 'calculated', 'in_review', 'approved'].includes(item.status),
      ),
    [sessionsData],
  );
  const selected = relevant.find((item) => item.id === selectedId) ?? relevant[0];

  return (
    <div className="space-y-5">
      <header className="space-y-1">
        <h1 className="text-lg font-semibold">Certificados</h1>
        <p className="text-muted-foreground text-sm">
          Previsualice el certificado de cada calibración, revísela (metrólogo) y descargue
          el PDF. Todo es borrador: la emisión oficial corresponde a Metrocal.
        </p>
      </header>

      <div className="grid gap-4 lg:grid-cols-[320px_1fr]">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Calibraciones</CardTitle>
            <CardDescription>
              {relevant.length === 0
                ? 'No hay calibraciones procesadas todavía.'
                : 'Elija una para ver su certificado.'}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <ul className="space-y-1">
              {relevant.map((item) => {
                const status = SESSION_STATUS[item.status] ?? {
                  label: item.status,
                  variant: 'outline' as const,
                };
                const active = selected?.id === item.id;
                return (
                  <li key={item.id}>
                    <button
                      type="button"
                      onClick={() => setSelectedId(item.id)}
                      className={
                        'w-full rounded-md border p-2 text-left text-sm ' +
                        (active ? 'border-primary bg-accent/40' : 'border-border hover:bg-accent/30')
                      }
                    >
                      <span className="font-medium">{item.reference}</span>
                      <span className="text-muted-foreground block text-xs">
                        {item.client_name || 'sin cliente'}
                      </span>
                      <Badge variant={status.variant} className="mt-1">
                        {status.label}
                      </Badge>
                    </button>
                  </li>
                );
              })}
            </ul>
          </CardContent>
        </Card>

        {selected ? (
          <SessionCertificate
            key={selected.id}
            session={selected}
            canReview={auth.canConfigure}
          />
        ) : (
          <Card>
            <CardContent className="text-muted-foreground pt-6 text-sm">
              Seleccione una calibración de la lista para ver su certificado. Para capturar
              una nueva, vaya a «Calibraciones».
            </CardContent>
          </Card>
        )}
      </div>
    </div>
  );
}

/** Detalle del certificado de una sesión: previsualización, PDF y revisión. */
function SessionCertificate({ session, canReview }: { session: Session; canReview: boolean }) {
  const runs = useQuery(sessionRunsQuery(session.id)).data?.items ?? [];
  const lastOk = runs.find((run) => run.status === 'ok');
  const definition = useQuery(definitionQuery(session.version_id)).data;
  const generatePDF = useGenerateCertificatePDF(lastOk?.id ?? '');
  const review = useReviewSession();
  const [profile, setProfile] = useState('');

  const profiles = definition?.certificate_profiles ?? [];
  const effectiveProfile = profile || profiles[0]?.name || '';
  const status = SESSION_STATUS[session.status] ?? { label: session.status, variant: 'outline' as const };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex flex-wrap items-center gap-2 text-base">
          {session.reference}
          <Badge variant={status.variant}>{status.label}</Badge>
          {session.certificate_number ? (
            <span className="font-mono text-xs">{session.certificate_number}</span>
          ) : null}
        </CardTitle>
        <CardDescription>
          {session.client_name || 'sin cliente'} · {session.instrument_code || 'sin equipo'} ·{' '}
          {definition ? `${definition.method.code} · ${definition.version.label}` : '…'}
          {session.reviewed_by ? ` · revisada por ${session.reviewed_by}` : ''}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {!lastOk ? (
          <p className="text-muted-foreground text-sm">
            Esta calibración no tiene una ejecución correcta todavía: proceselá desde el
            asistente («Calibraciones»).
          </p>
        ) : (
          <>
            <div className="flex flex-wrap items-center gap-2">
              <Button size="sm" variant="outline" asChild>
                <a
                  href={`/api/v1/runs/${lastOk.id}/certificate`}
                  target="_blank"
                  rel="noreferrer"
                >
                  <FileText aria-hidden />
                  Previsualizar (HTML)
                </a>
              </Button>
              {profiles.length > 0 ? (
                <>
                  <label className="text-sm" htmlFor="cert-page-profile">
                    <span className="text-muted-foreground mr-2 text-xs">Formato</span>
                    <select
                      id="cert-page-profile"
                      className="border-input bg-background rounded-md border px-3 py-2 text-sm"
                      value={effectiveProfile}
                      onChange={(event) => setProfile(event.target.value)}
                    >
                      {profiles.map((candidate) => (
                        <option key={candidate.name} value={candidate.name}>
                          {candidate.name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <Button
                    size="sm"
                    onClick={() => {
                      const feedback = savingToast('Generando el PDF…');
                      generatePDF.mutate(effectiveProfile, {
                        onSuccess: () => feedback.success('PDF del certificado generado.'),
                        onError: (error) => feedback.error(error, 'No fue posible generar el PDF'),
                      });
                    }}
                    disabled={generatePDF.isPending || !effectiveProfile}
                  >
                    {generatePDF.isPending ? 'Generando…' : 'Generar PDF (borrador)'}
                  </Button>
                </>
              ) : null}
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
                  sha256 {generatePDF.data.pdf_sha256.slice(0, 16)}…
                </span>
              </p>
            ) : null}

            <div className="border-border rounded-md border border-dashed p-3 text-sm">
              {session.reviewed_at ? (
                <p>
                  <CheckCircle2 aria-hidden className="mr-1 inline size-4 text-green-700" />
                  Revisada el {new Date(session.reviewed_at).toLocaleString('es-NI')} por{' '}
                  {session.reviewed_by}.
                </p>
              ) : canReview ? (
                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    size="sm"
                    onClick={() => {
                      const feedback = savingToast('Aprobando revisión…');
                      review.mutate(session.id, {
                        onSuccess: (reviewed) =>
                          feedback.success(`Revisión aprobada: ${reviewed.certificate_number}.`),
                        onError: (error) => feedback.error(error, 'No fue posible aprobar'),
                      });
                    }}
                    disabled={review.isPending}
                  >
                    {review.isPending ? 'Revisando…' : 'Aprobar revisión y asignar número'}
                  </Button>
                  <span className="text-muted-foreground text-xs">
                    Antes de aprobar, verifique los datos en la previsualización. Sigue
                    siendo borrador.
                  </span>
                </div>
              ) : (
                <p className="text-muted-foreground text-xs">
                  Pendiente de revisión por el metrólogo.
                </p>
              )}
              {review.isError ? (
                <p className="text-destructive mt-1 text-xs">{String(review.error)}</p>
              ) : null}
            </div>
          </>
        )}
        <p className="text-muted-foreground text-xs">
          ¿Falta algo en los datos? Corrija en{' '}
          <Link to="/calibrations" className="underline">
            Calibraciones
          </Link>{' '}
          y vuelva a procesar.
        </p>
      </CardContent>
    </Card>
  );
}
