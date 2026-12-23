import { useMemo, useState } from 'react';
import { PackagePlus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useExtractTemplate } from '@/features/methods/api/methods.queries';
import { engineKey } from '@/features/methods/api/engine-values';
import { subprocessOf } from '@/features/methods/semantics.gen';
import type { Definition } from '@/features/methods/api/types';

/**
 * Guarda un subproceso como plantilla reutilizable (ADR 0014). La selección
 * se compone de los escalares del subproceso y de los bloques cuya mayoría de
 * columnas pertenece a él: un bloque viaja entero o no viaja, nunca partido.
 * Las fórmulas se extraen textualmente; aquí no se redacta ninguna.
 */
export function SaveTemplateControl({
  definition,
  subprocessKey,
  subprocessLabel,
}: {
  definition: Definition;
  subprocessKey: string;
  subprocessLabel: string;
}) {
  const extract = useExtractTemplate();
  const [openForm, setOpenForm] = useState(false);
  const [name, setName] = useState('');
  const [title, setTitle] = useState(subprocessLabel);

  const selection = useMemo(() => {
    // Subproceso dominante de cada bloque, por mayoría de sus columnas.
    const votes = new Map<string, Map<string, number>>();
    for (const variable of definition.variables) {
      if (!variable.block_name) continue;
      const tally = votes.get(variable.block_name) ?? new Map<string, number>();
      const subprocess = subprocessOf(engineKey(variable));
      tally.set(subprocess, (tally.get(subprocess) ?? 0) + 1);
      votes.set(variable.block_name, tally);
    }
    const blocks: string[] = [];
    for (const [block, tally] of votes) {
      const winner = [...tally.entries()].sort((a, b) => b[1] - a[1])[0];
      if (winner?.[0] === subprocessKey) blocks.push(block);
    }
    const variables = definition.variables
      .filter(
        (variable) =>
          !variable.block_name && subprocessOf(engineKey(variable)) === subprocessKey,
      )
      .map((variable) => ({ block_name: '', key: variable.key }));
    return { blocks: blocks.sort(), variables };
  }, [definition.variables, subprocessKey]);

  const empty = selection.blocks.length === 0 && selection.variables.length === 0;
  if (empty) return null;

  const submit = () => {
    extract.mutate(
      {
        name: name.trim(),
        title: title.trim(),
        description: `Extraída del subproceso «${subprocessLabel}» de ${definition.method.code} · ${definition.version.label}.`,
        version_id: definition.version.id,
        variables: selection.variables,
        blocks: selection.blocks,
        reference_tables: [],
      },
      { onSuccess: () => setOpenForm(false) },
    );
  };

  return (
    <div className="border-border rounded-md border border-dashed p-2">
      {openForm ? (
        <div className="flex flex-wrap items-end gap-2">
          <div className="space-y-1 text-sm">
            <Label htmlFor="template-name" className="text-muted-foreground text-xs">
              Nombre de la plantilla (minúsculas y guiones)
            </Label>
            <Input
              id="template-name"
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="densidad-del-aire"
              className="w-56"
            />
          </div>
          <div className="space-y-1 text-sm">
            <Label htmlFor="template-title" className="text-muted-foreground text-xs">
              Título
            </Label>
            <Input
              id="template-title"
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              className="w-64"
            />
          </div>
          <Button size="sm" onClick={submit} disabled={extract.isPending || !name.trim()}>
            {extract.isPending ? 'Guardando…' : 'Guardar plantilla'}
          </Button>
          <Button size="sm" variant="ghost" onClick={() => setOpenForm(false)}>
            Cancelar
          </Button>
          {extract.isError ? (
            <p className="text-destructive w-full text-xs">{String(extract.error)}</p>
          ) : null}
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <Button size="sm" variant="outline" onClick={() => setOpenForm(true)}>
            <PackagePlus aria-hidden /> Guardar como plantilla
          </Button>
          <span className="text-muted-foreground">
            {selection.variables.length} escalares
            {selection.blocks.length > 0 ? ` · bloques: ${selection.blocks.join(', ')}` : ''} — las
            dependencias externas quedarán declaradas como entradas.
          </span>
        </div>
      )}
      {extract.isSuccess ? (
        <p className="mt-1 text-xs text-green-700 dark:text-green-400">
          Plantilla guardada en la biblioteca.
        </p>
      ) : null}
    </div>
  );
}
