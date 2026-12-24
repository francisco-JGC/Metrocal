import { cn } from '@/lib/utils';

/** Marcador de carga con pulso: mantiene la maqueta mientras llegan datos. */
function Skeleton({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn('bg-accent animate-pulse rounded-md', className)} {...props} />;
}

export { Skeleton };
