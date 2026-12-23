import { createFileRoute, Link } from '@tanstack/react-router';
import { Activity, FileCog, Package } from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';

export const Route = createFileRoute('/settings')({
  component: SettingsPage,
});

const ITEMS = [
  {
    to: '/methods',
    icon: FileCog,
    title: 'Métodos de cálculo',
    description:
      'Los motores de procesamiento de resultados: versiones, catálogos de patrones, ' +
      'parámetros, fórmulas y certificados de cada método. Validados contra el libro ' +
      'original; cada cambio queda auditado.',
  },
  {
    to: '/templates',
    icon: Package,
    title: 'Plantillas de subproceso',
    description:
      'Piezas reutilizables extraídas de métodos existentes para componer métodos nuevos ' +
      'sin escribir fórmulas.',
  },
  {
    to: '/system',
    icon: Activity,
    title: 'Estado del sistema',
    description: 'Sondas de la plataforma: base de datos, motor de cálculo y servicio PDF.',
  },
] as const;

/**
 * Configuración: aquí vive lo técnico (métodos de cálculo, plantillas,
 * estado). El trabajo diario — calibrar y certificar — está en su propio
 * menú y no necesita nada de esta sección.
 */
function SettingsPage() {
  return (
    <div className="space-y-5">
      <header className="space-y-1">
        <h1 className="text-lg font-semibold">Configuración</h1>
        <p className="text-muted-foreground text-sm">
          Administración técnica de la plataforma. Se usa al montar o mantener un método,
          no durante las calibraciones del día a día.
        </p>
      </header>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {ITEMS.map((item) => (
          <Link key={item.title} to={item.to} className="block">
            <Card className="hover:bg-accent/40 h-full">
              <CardHeader>
                <item.icon aria-hidden className="text-muted-foreground size-6" />
                <CardTitle className="text-base">{item.title}</CardTitle>
                <CardDescription>{item.description}</CardDescription>
              </CardHeader>
              <CardContent />
            </Card>
          </Link>
        ))}
      </div>
    </div>
  );
}
