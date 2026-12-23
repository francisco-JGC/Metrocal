import { useState } from 'react';
import { createFileRoute, Link } from '@tanstack/react-router';
import { Plus, Trash2 } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { definitionQuery } from '@/features/methods/api/methods.queries';
import { MethodFlow } from '@/features/designer/components/method-flow';
import { useMethodGraph } from '@/features/designer/hooks/use-method-graph';
import { useMethodDesigner } from '@/features/designer/hooks/use-method-designer';
import { useSession } from '@/features/auth/hooks/use-session';

export const Route = createFileRoute('/designer/$versionId')({
  loader: ({ context, params }) =>
    context.queryClient.ensureQueryData(definitionQuery(params.versionId)),
  component: DesignerPage,
});

/**
 * Diseñador visual del método: el grafo representa las dependencias reales
 * que ordenan la ejecución en el motor. Crear bloques y variables, consultar
 * impacto y navegar a la edición de fórmulas; todo persiste por la API y
 * queda auditado con el usuario responsable.
 */
function DesignerPage() {
  const { versionId } = Route.useParams();
  const designer = useMethodDesigner(versionId);
  const session = useSession();
  const definition = designer.definition.data;
  const graph = useMethodGraph(definition, designer.focused);

  const [blockName, setBlockName] = useState('');
  const [blockRows, setBlockRows] = useState('10');

  if (!definition) return <p className="text-muted-foreground text-sm">Cargando…</p>;

  const selected = designer.selectedVariable;
  const canEdit = designer.editable && session.canConfigure;

  return (
    <div className="space-y-5">
      <header className="space-y-1">
        <Link
          to="/versions/$id"
          params={{ id: versionId }}
          className="text-muted-foreground text-xs hover:underline"
        >
          ← {definition.method.code} · {definition.version.label}
        </Link>
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="text-lg font-semibold">Diseñador de procesamiento</h1>
          <Badge variant="outline">
            {definition.variables.length} variables · {definition.blocks.length} bloques
          </Badge>
          {!canEdit ? (
            <Badge variant="warning">solo lectura: clone la versión o cambie de rol</Badge>
          ) : null}
        </div>
        <p className="text-muted-foreground text-sm">
          Cada arista es una dependencia real del motor. Seleccione un nodo para ver su
          impacto; use el filtro para aislar su vecindario.
        </p>
      </header>

      <div className="flex flex-wrap items-center gap-2">
        <Label htmlFor="focus">Enfocar variable:</Label>
        <Input
          id="focus"
          className="w-64"
          placeholder="p. ej. u_rep"
          value={designer.focused ?? ''}
          onChange={(event) => designer.setFocused(event.target.value || null)}
        />
        {designer.focused ? (
          <Button size="sm" variant="ghost" onClick={() => designer.setFocused(null)}>
            Quitar foco
          </Button>
        ) : null}
      </div>

      <MethodFlow nodes={graph.nodes} edges={graph.edges} onSelect={designer.select} />

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Bloques de procesamiento</CardTitle>
            <CardDescription>
              Colecciones de filas que ejecutan la misma fórmula. El borrado valida que
              ninguna fórmula externa dependa de sus columnas.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <ul className="space-y-1 text-sm">
              {definition.blocks.map((block) => (
                <li key={block.name} className="flex items-center justify-between gap-2">
                  <span className="font-mono">{block.name}</span>
                  <span className="text-muted-foreground text-xs">
                    {block.min_rows === block.max_rows
                      ? `${block.min_rows} filas`
                      : `hasta ${block.max_rows ?? '∞'} filas`}
                  </span>
                  {canEdit ? (
                    <Button
                      size="sm"
                      variant="ghost"
                      aria-label={`Eliminar bloque ${block.name}`}
                      onClick={() => designer.deleteBlock.mutate(block.name)}
                      disabled={designer.deleteBlock.isPending}
                    >
                      <Trash2 aria-hidden className="size-4" />
                    </Button>
                  ) : null}
                </li>
              ))}
            </ul>
            {designer.deleteBlock.isError ? (
              <p role="alert" className="text-destructive text-xs">
                {String(designer.deleteBlock.error)}
              </p>
            ) : null}
            {canEdit ? (
              <form
                className="flex flex-wrap items-end gap-2"
                onSubmit={(event) => {
                  event.preventDefault();
                  if (blockName.trim()) {
                    designer.createBlock(blockName.trim(), Number(blockRows) || 10, '');
                    setBlockName('');
                  }
                }}
              >
                <div className="space-y-1">
                  <Label htmlFor="new-block">Nuevo bloque</Label>
                  <Input
                    id="new-block"
                    className="w-44"
                    placeholder="nombre_del_bloque"
                    value={blockName}
                    onChange={(event) => setBlockName(event.target.value)}
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="new-block-rows">Filas máx.</Label>
                  <Input
                    id="new-block-rows"
                    className="w-20"
                    inputMode="numeric"
                    value={blockRows}
                    onChange={(event) => setBlockRows(event.target.value)}
                  />
                </div>
                <Button type="submit" size="sm" disabled={designer.creatingBlock}>
                  <Plus aria-hidden className="size-4" />
                  Crear bloque
                </Button>
              </form>
            ) : null}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Nueva variable o columna</CardTitle>
            <CardDescription>
              Una variable con bloque es una columna: su fórmula se ejecuta una vez por
              fila. Un algoritmo parametrizado es una fórmula que referencia sus
              parámetros por nombre.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {canEdit ? (
              <form
                className="grid grid-cols-1 gap-3 sm:grid-cols-2"
                onSubmit={(event) => {
                  event.preventDefault();
                  designer.saveDraft();
                }}
              >
                <div className="space-y-1">
                  <Label htmlFor="draft-key">Nombre</Label>
                  <Input
                    id="draft-key"
                    required
                    value={designer.draft.key}
                    onChange={(event) =>
                      designer.setDraft({ ...designer.draft, key: event.target.value })
                    }
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="draft-role">Papel</Label>
                  <select
                    id="draft-role"
                    className="border-input bg-background h-10 w-full rounded-md border px-2 text-sm"
                    value={designer.draft.role}
                    onChange={(event) =>
                      designer.setDraft({
                        ...designer.draft,
                        role: event.target.value as typeof designer.draft.role,
                      })
                    }
                  >
                    <option value="input">entrada</option>
                    <option value="intermediate">intermedia</option>
                    <option value="result">resultado</option>
                  </select>
                </div>
                <div className="space-y-1">
                  <Label htmlFor="draft-block">Bloque (vacío = global)</Label>
                  <select
                    id="draft-block"
                    className="border-input bg-background h-10 w-full rounded-md border px-2 text-sm"
                    value={designer.draft.blockName}
                    onChange={(event) =>
                      designer.setDraft({ ...designer.draft, blockName: event.target.value })
                    }
                  >
                    <option value="">— global —</option>
                    {definition.blocks.map((block) => (
                      <option key={block.name} value={block.name}>
                        {block.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1">
                  <Label htmlFor="draft-unit">Unidad (opcional)</Label>
                  <Input
                    id="draft-unit"
                    value={designer.draft.unit}
                    onChange={(event) =>
                      designer.setDraft({ ...designer.draft, unit: event.target.value })
                    }
                  />
                </div>
                {designer.draft.role !== 'input' ? (
                  <div className="space-y-1 sm:col-span-2">
                    <Label htmlFor="draft-formula">Fórmula</Label>
                    <Input
                      id="draft-formula"
                      required
                      className="font-mono"
                      placeholder="p. ej. promedio(serie) / raiz(cuenta(serie))"
                      value={designer.draft.formula}
                      onChange={(event) =>
                        designer.setDraft({ ...designer.draft, formula: event.target.value })
                      }
                    />
                  </div>
                ) : null}
                <div className="sm:col-span-2">
                  <Button type="submit" size="sm" disabled={designer.savingDraft}>
                    <Plus aria-hidden className="size-4" />
                    {designer.savingDraft ? 'Guardando…' : 'Crear variable'}
                  </Button>
                  {designer.draftError ? (
                    <p role="alert" className="text-destructive mt-1 text-xs">
                      {String(designer.draftError)}
                    </p>
                  ) : null}
                </div>
              </form>
            ) : (
              <p className="text-muted-foreground text-sm">
                Esta versión no admite cambios con su rol o estado actual.
              </p>
            )}
          </CardContent>
        </Card>
      </div>

      {selected ? (
        <Card>
          <CardHeader>
            <CardTitle className="flex flex-wrap items-center gap-2">
              <span className="font-mono text-sm">
                {selected.block_name ? `${selected.block_name}__` : ''}
                {selected.key}
              </span>
              <Badge variant="outline">{selected.role}</Badge>
              {selected.pending_approval ? <Badge variant="warning">pendiente</Badge> : null}
            </CardTitle>
            <CardDescription>
              {selected.formula ? (
                <span className="font-mono text-xs">{selected.formula}</span>
              ) : (
                'entrada capturada'
              )}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-2 text-sm">
            {designer.impact.data ? (
              <>
                <p>
                  <strong>La usan:</strong>{' '}
                  {designer.impact.data.used_by.length > 0
                    ? designer.impact.data.used_by.join(', ')
                    : 'nadie'}
                </p>
                <p>
                  <strong>Depende de:</strong>{' '}
                  {designer.impact.data.depends_on.length > 0
                    ? designer.impact.data.depends_on.join(', ')
                    : 'nada'}
                </p>
              </>
            ) : null}
            <div className="flex gap-2">
              <Button size="sm" variant="outline" asChild>
                <Link to="/versions/$id" params={{ id: versionId }}>
                  Editar fórmula en el panel
                </Link>
              </Button>
              {canEdit ? (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() =>
                    designer.deleteVariable.mutate({
                      key: selected.key,
                      ...(selected.block_name ? { block: selected.block_name } : {}),
                    })
                  }
                  disabled={designer.deleteVariable.isPending}
                >
                  <Trash2 aria-hidden className="size-4" />
                  Eliminar variable
                </Button>
              ) : null}
            </div>
            {designer.deleteVariable.isError ? (
              <p role="alert" className="text-destructive text-xs">
                {String(designer.deleteVariable.error)}
              </p>
            ) : null}
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}
