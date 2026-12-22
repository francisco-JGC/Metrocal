import { createFileRoute } from '@tanstack/react-router';
import { SystemStatus } from '@/features/health/components/system-status';
import { readinessQuery } from '@/features/health/api/health.queries';

export const Route = createFileRoute('/sistema')({
  loader: ({ context }) => context.queryClient.ensureQueryData(readinessQuery),
  // El estado del sistema nunca debe bloquear la navegacion si la API falla.
  errorComponent: () => <SystemStatus />,
  component: SystemPage,
});

function SystemPage() {
  return (
    <div className="max-w-2xl">
      <SystemStatus />
    </div>
  );
}
