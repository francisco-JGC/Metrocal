import { createFileRoute } from '@tanstack/react-router';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { SystemStatus } from '@/features/health/components/system-status';
import { t } from '@/i18n/es';

export const Route = createFileRoute('/')({
  component: HomePage,
});

function HomePage() {
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Card>
        <CardHeader>
          <CardTitle>{t.home.title}</CardTitle>
          <CardDescription>{t.home.description}</CardDescription>
        </CardHeader>
        <CardContent>
          <p className="border-warning/40 bg-warning/10 rounded-md border p-3 text-sm">
            {t.home.notice}
          </p>
        </CardContent>
      </Card>
      <SystemStatus />
    </div>
  );
}
