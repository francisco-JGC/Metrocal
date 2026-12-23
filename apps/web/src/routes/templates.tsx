import { createFileRoute, Link } from '@tanstack/react-router';
import { useQuery } from '@tanstack/react-query';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { templatesQuery } from '@/features/methods/api/methods.queries';
import { semanticName } from '@/features/methods/semantics.gen';

export const Route = createFileRoute('/templates')({
  component: TemplatesPage,
});

/**
 * Biblioteca de plantillas de subproceso de la instalación (ADR 0014). Cada
 * plantilla nació por extracción de una versión concreta — nunca por
 * redacción — y declara qué entradas externas necesita. Aplicarla no valida
 * nada: lo insertado queda pendiente de aprobación.
 */
function TemplatesPage() {
  const templates = useQuery(templatesQuery).data?.items ?? [];

  return (
    <div className="space-y-5">
      <header className="space-y-1">
        <h1 className="text-lg font-semibold">Plantillas de subproceso</h1>
        <p className="text-muted-foreground text-sm">
          Piezas reutilizables extraídas de métodos existentes, con sus fórmulas textuales y sus
          entradas declaradas. Para crear una: abra un método, vista «Subprocesos», «Guardar como
          plantilla». Para usarla: en una versión borrador, «Añadir desde plantilla».
        </p>
      </header>

      {templates.length === 0 ? (
        <p className="text-muted-foreground text-sm">La biblioteca está vacía.</p>
      ) : null}

      {templates.map((template) => (
        <Card key={template.id}>
          <CardHeader>
            <CardTitle className="flex flex-wrap items-center gap-2 text-base">
              {template.title}
              <Badge variant="outline">{template.name}</Badge>
              <Badge variant="secondary">pendiente de aprobación al aplicar</Badge>
            </CardTitle>
            {template.description ? (
              <p className="text-muted-foreground text-sm">{template.description}</p>
            ) : null}
          </CardHeader>
          <CardContent className="space-y-2 text-sm">
            <p className="text-muted-foreground text-xs">
              Origen:{' '}
              <Link
                to="/versions/$id"
                params={{ id: template.origin_version_id }}
                className="hover:underline"
              >
                {template.origin_method_code} · {template.origin_label}
              </Link>{' '}
              — {(template.variables ?? []).length} variables · {(template.blocks ?? []).length}{' '}
              bloques · {(template.reference_tables ?? []).length} tablas.
            </p>
            {(template.inputs ?? []).length > 0 ? (
              <div className="text-xs">
                <p className="font-medium">Entradas que la plantilla necesita del método destino:</p>
                <ul className="text-muted-foreground mt-1 list-disc space-y-0.5 pl-4">
                  {(template.inputs ?? []).map((input) => {
                    const qualified = input.block_name
                      ? `${input.block_name}__${input.key}`
                      : input.key;
                    return (
                      <li key={qualified}>
                        {semanticName(qualified)}
                        {input.unit ? ` (${input.unit})` : ''}
                        {input.block_name ? ` — columna del bloque ${input.block_name}` : ''}
                      </li>
                    );
                  })}
                </ul>
              </div>
            ) : (
              <p className="text-muted-foreground text-xs">
                Autocontenida: no necesita entradas externas.
              </p>
            )}
          </CardContent>
        </Card>
      ))}
    </div>
  );
}
