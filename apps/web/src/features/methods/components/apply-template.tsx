import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { PackageOpen } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  templatesQuery,
  useApplyTemplate,
} from '@/features/methods/api/methods.queries';
import { semanticName } from '@/features/methods/semantics.gen';

/**
 * Inserta una plantilla de la biblioteca en esta versión borrador. Los
 * choques de nombre se rechazan (nunca se fusionan en silencio) y todo lo
 * insertado queda pendiente de aprobación: hay que validarlo en el motor.
 */
export function ApplyTemplateControl({ versionId }: { versionId: string }) {
  const templates = useQuery(templatesQuery).data?.items ?? [];
  const apply = useApplyTemplate(versionId);
  const [selected, setSelected] = useState('');

  if (templates.length === 0) return null;

  const result = apply.data;

  return (
    <div className="border-border space-y-2 rounded-md border border-dashed p-3">
      <div className="flex flex-wrap items-end gap-2">
        <label className="min-w-0 space-y-1 text-sm">
          <span className="text-muted-foreground block text-xs">Añadir desde plantilla</span>
          <select
            className="border-input bg-background w-full max-w-80 rounded-md border px-3 py-2 text-sm"
            value={selected}
            onChange={(event) => setSelected(event.target.value)}
          >
            <option value="">— elija una plantilla —</option>
            {templates.map((template) => (
              <option key={template.id} value={template.id}>
                {template.title} ({template.origin_method_code} · {template.origin_label})
              </option>
            ))}
          </select>
        </label>
        <Button
          size="sm"
          variant="outline"
          onClick={() => apply.mutate(selected)}
          disabled={!selected || apply.isPending}
        >
          <PackageOpen aria-hidden />
          {apply.isPending ? 'Aplicando…' : 'Aplicar plantilla'}
        </Button>
      </div>
      {apply.isError ? <p className="text-destructive text-xs">{String(apply.error)}</p> : null}
      {result ? (
        <div className="text-xs">
          <p className="text-green-700 dark:text-green-400">
            Insertado: {result.created_variables} variables, {result.created_blocks} bloques,{' '}
            {result.created_tables} tablas, {result.created_inputs} entradas creadas. Todo queda
            pendiente de aprobación: valide la versión en el motor.
          </p>
          {result.pending_inputs.length > 0 ? (
            <p className="mt-1 text-amber-700 dark:text-amber-400">
              Entradas que debe aportar usted (columnas de bloques ajenos a la plantilla):{' '}
              {result.pending_inputs
                .map((input) =>
                  semanticName(
                    input.block_name ? `${input.block_name}__${input.key}` : input.key,
                  ),
                )
                .join(' · ')}
            </p>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
