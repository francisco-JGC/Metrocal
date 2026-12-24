import { useMemo, useState } from 'react';
import { createFileRoute, Link } from '@tanstack/react-router';
import { useQuery } from '@tanstack/react-query';
import { CheckCircle2, Download, Eye, FileBadge, FileText } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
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
  definitionQuery,
  sessionRunsQuery,
  sessionsQuery,
  useGenerateCertificatePDF,
  useReviewSession,
} from '@/features/methods/api/methods.queries';
import { useSession } from '@/features/auth/hooks/use-session';
import { savingToast } from '@/lib/feedback';
import { SESSION_STATUS } from './calibrations';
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
  const sessionsData = useQuery(sessionsQuery);
  const [selectedId, setSelectedId] = useState(search.session ?? '');

  const relevant = useMemo(
    () =>
      (sessionsData.data?.items ?? []).filter((item) =>
        ['captured', 'calculated', 'in_review', 'approved'].includes(item.status),
      ),
    [sessionsData.data],
  );
  const selected = relevant.find((item) => item.id === selectedId) ?? relevant[0];

  return (
    <div className="animate-in fade-in slide-in-from-bottom-2 space-y-5 duration-300">
      <header className="space-y-1">
        <h1 className="text-lg font-semibold">Certificados</h1>
        <p className="text-muted-foreground text-sm">
          Previsualice el certificado de cada calibración, apruebe la revisión (metrólogo) y
          descargue el PDF. Todo es borrador: la emisión oficial corresponde a Metrocal.
        </p>
      </header>

      <div className="grid gap-4 lg:grid-cols-[320px_1fr]">
        <Card className="h-fit">
          <CardHeader>
            <CardTitle className="text-base">Calibraciones</CardTitle>
            <CardDescription>
              {sessionsData.isPending
                ? 'Cargando…'
                : relevant.length === 0
                  ? 'No hay calibraciones procesadas todavía.'
                  : 'Elija una para ver su certificado.'}
            </CardDescription>
          </CardHeader>
          <CardContent>
            {sessionsData.isPending ? (
              <div className="space-y-2">
                {[1, 2, 3].map((row) => (
                  <Skeleton key={row} className="h-16 w-full" />
                ))}
              </div>
            ) : (
              <ul className="space-y-1.5">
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
                          'w-full rounded-md border p-2.5 text-left text-sm transition-colors ' +
                          (active
                            ? 'border-primary bg-accent/40'
                            : 'border-border hover:bg-accent/30')
                        }
                      >
                        <span className="font-medium">{item.reference}</span>
                        <span className="text-muted-foreground block truncate text-xs">
                          {item.client_name || 'sin cliente'}
                        </span>
                        <Badge variant={status.variant} className="mt-1.5">
                          {status.label}
                        </Badge>
                      </button>
                    </li>
                  );
                })}
                {relevant.length === 0 ? (
                  <li className="text-muted-foreground py-8 text-center text-sm">
                    <FileBadge aria-hidden className="mx-auto mb-2 size-8 opacity-40" />
                    Procese una calibración en «Calibraciones» para verla aquí.
                  </li>
                ) : null}
              </ul>
            )}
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
  const runs = useQuery(sessionRunsQuery(session.id));
  const lastOk = (runs.data?.items ?? []).find((run) => run.status === 'ok');
  const definition = useQuery(definitionQuery(session.version_id)).data;
  const generatePDF = useGenerateCertificatePDF(lastOk?.id ?? '');
  const review = useReviewSession();
  const [profile, setProfile] = useState('');

  const profiles = definition?.certificate_profiles ?? [];
  const effectiveProfile = profile || profiles[0]?.name || '';
  const status = SESSION_STATUS[session.status] ?? {
    label: session.status,
    variant: 'outline' as const,
  };

  const generate = () => {
    const feedback = savingToast('Generando el PDF…');
    generatePDF.mutate(effectiveProfile, {
      onSuccess: () => feedback.success('PDF del certificado generado.'),
      onError: (error) => feedback.error(error, 'No fue posible generar el PDF'),
    });
  };
  const approve = () => {
    const feedback = savingToast('Aprobando revisión…');
    review.mutate(session.id, {
      onSuccess: (reviewed) =>
        feedback.success(`Revisión aprobada: ${reviewed.certificate_number}.`),
      onError: (error) => feedback.error(error, 'No fue posible aprobar'),
    });
  };

  return (
    <Card className="animate-in fade-in duration-200">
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
        {runs.isPending ? (
          <Skeleton className="h-24 w-full" />
        ) : !lastOk ? (
          <p className="text-muted-foreground text-sm">
            Esta calibración no tiene una ejecución correcta todavía: procésela desde el
            asistente («Calibraciones» → Continuar → Resultados).
          </p>
        ) : (
          <>
            <div className="flex flex-wrap items-center gap-2">
              <PreviewDialog runId={lastOk.id} reference={session.reference} profile={effectiveProfile} />
              {profiles.length > 0 ? (
                <>
                  <label className="text-sm" htmlFor="cert-page-profile">
                    <span className="text-muted-foreground mr-2 text-xs">Formato</span>
                    <select
                      id="cert-page-profile"
                      className="border-input bg-background h-9 rounded-md border px-3 text-sm"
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
                    onClick={generate}
                    disabled={generatePDF.isPending || !effectiveProfile}
                  >
                    <FileText aria-hidden />
                    {generatePDF.isPending ? 'Generando…' : 'Generar PDF (borrador)'}
                  </Button>
                </>
              ) : null}
            </div>
            {generatePDF.data ? (
              <p className="animate-in fade-in text-sm duration-200">
                <a
                  className="text-primary inline-flex items-center gap-1 underline"
                  href={`/api/v1/certificate-drafts/${generatePDF.data.id}/pdf`}
                  target="_blank"
                  rel="noreferrer"
                >
                  <Download aria-hidden className="size-3.5" /> Descargar el PDF
                </a>{' '}
                <span className="text-muted-foreground text-xs">
                  sha256 {generatePDF.data.pdf_sha256.slice(0, 16)}… · BORRADOR sin validez
                  oficial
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
                  <AlertDialog>
                    <AlertDialogTrigger asChild>
                      <Button size="sm" disabled={review.isPending}>
                        {review.isPending ? 'Aprobando…' : 'Aprobar revisión y asignar número'}
                      </Button>
                    </AlertDialogTrigger>
                    <AlertDialogContent>
                      <AlertDialogTitle>
                        ¿Aprobar la revisión de {session.reference}?
                      </AlertDialogTitle>
                      <AlertDialogDescription>
                        Antes de aprobar, verifique los datos en la previsualización. La
                        revisión se sella con su identidad en la bitácora y asigna el número
                        de la serie anual; el documento sigue siendo borrador sin validez
                        oficial.
                      </AlertDialogDescription>
                      <AlertDialogFooter>
                        <AlertDialogCancel>Cancelar</AlertDialogCancel>
                        <AlertDialogAction onClick={approve}>Aprobar revisión</AlertDialogAction>
                      </AlertDialogFooter>
                    </AlertDialogContent>
                  </AlertDialog>
                  <span className="text-muted-foreground text-xs">
                    Revisión del metrólogo: queda auditada y asigna numeración de serie.
                  </span>
                </div>
              ) : (
                <p className="text-muted-foreground text-xs">
                  Pendiente de revisión por el metrólogo.
                </p>
              )}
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

/** Previsualización del certificado embebida en un modal (formato real). */
function PreviewDialog({
  runId,
  reference,
  profile,
}: {
  runId: string;
  reference: string;
  profile: string;
}) {
  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button size="sm" variant="outline">
          <Eye aria-hidden /> Previsualizar
        </Button>
      </DialogTrigger>
      <DialogContent className="flex h-[85vh] max-w-4xl flex-col">
        <DialogHeader>
          <DialogTitle>Vista previa del certificado</DialogTitle>
          <DialogDescription>
            {reference} · borrador sin validez oficial. El PDF final puede variar ligeramente
            en la paginación.
          </DialogDescription>
        </DialogHeader>
        <iframe
          src={`/api/v1/runs/${runId}/certificate${profile ? `?profile=${encodeURIComponent(profile)}` : ''}`}
          title={`Certificado (borrador) de ${reference}`}
          className="bg-background min-h-0 w-full flex-1 rounded-md border"
        />
      </DialogContent>
    </Dialog>
  );
}
