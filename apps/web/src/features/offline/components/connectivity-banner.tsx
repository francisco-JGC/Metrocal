import { useEffect, useState } from 'react';
import { CloudOff, RefreshCw, Wifi } from 'lucide-react';
import { useOnlineStatus } from '@/hooks/use-online-status';
import { countByStatus } from '@/offline/outbox';
import { t } from '@/i18n/es';
import { cn } from '@/lib/utils';

/**
 * Indicador permanente de conectividad y de la cola de sincronizacion.
 * El tecnico debe saber siempre si sus mediciones ya llegaron al servidor.
 */
export function ConnectivityBanner({ className }: { className?: string }) {
  const online = useOnlineStatus();
  const [pending, setPending] = useState(0);
  const [conflicts, setConflicts] = useState(0);

  useEffect(() => {
    let cancelled = false;
    const refresh = async () => {
      try {
        const counts = await countByStatus();
        if (cancelled) return;
        setPending(counts.pending + counts.in_flight + counts.failed);
        setConflicts(counts.conflict);
      } catch {
        // IndexedDB puede no estar disponible (modo privado en algunos navegadores).
        // La interfaz degrada sin romperse; el detalle se reporta al sincronizar.
      }
    };
    void refresh();
    const timer = setInterval(() => void refresh(), 15_000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, []);

  return (
    <output
      aria-live="polite"
      className={cn('flex flex-wrap items-center gap-x-3 gap-y-1 text-xs', className)}
    >
      <span className="inline-flex items-center gap-1.5">
        {online ? (
          <Wifi aria-hidden className="size-3.5" />
        ) : (
          <CloudOff aria-hidden className="size-3.5" />
        )}
        {online ? t.connectivity.online : t.connectivity.offline}
      </span>
      {pending > 0 ? (
        <span className="inline-flex items-center gap-1.5">
          <RefreshCw aria-hidden className="size-3.5" />
          {t.connectivity.pendingOperations(pending)}
        </span>
      ) : null}
      {conflicts > 0 ? (
        <span className="text-destructive font-medium">{t.connectivity.conflicts(conflicts)}</span>
      ) : null}
    </output>
  );
}
