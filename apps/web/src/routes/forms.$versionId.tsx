import { useState } from 'react';
import { createFileRoute, Link } from '@tanstack/react-router';
import { ArrowDown, ArrowUp, Monitor, Plus, Smartphone, Trash2 } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { definitionQuery } from '@/features/methods/api/methods.queries';
import { useFormBuilder } from '@/features/forms/hooks/use-form-builder';
import { DynamicForm } from '@/features/forms/components/dynamic-form';
import { useSession } from '@/features/auth/hooks/use-session';
import { cn } from '@/lib/utils';

export const Route = createFileRoute('/forms/$versionId')({
  loader: ({ context, params }) =>
    context.queryClient.ensureQueryData(definitionQuery(params.versionId)),
  component: FormBuilderPage,
});

/**
 * Diseñador de formularios: secciones y campos vinculados a variables del
 * motor, tablas repetibles vinculadas a bloques, previsualización de
 * escritorio y móvil. La configuración se persiste versionada por la API.
 */
function FormBuilderPage() {
  const { versionId } = Route.useParams();
  const builder = useFormBuilder(versionId);
  const session = useSession();
  const [previewMobile, setPreviewMobile] = useState(false);
  const [previewScalars, setPreviewScalars] = useState<Record<string, string>>({});
  const definition = builder.definition.data;

  if (!definition) return <p className="text-muted-foreground text-sm">Cargando…</p>;

  const editable =
    session.canConfigure &&
    (definition.version.status === 'draft' || definition.version.status === 'in_validation');
  const draft = builder.draft;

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
        <h1 className="text-lg font-semibold">Diseñador de formularios</h1>
        <p className="text-muted-foreground text-sm">
          Los campos se vinculan a variables del motor y las tablas a bloques. La captura
          renderiza exactamente esta configuración.
        </p>
      </header>

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
        <div className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>Secciones</CardTitle>
              <CardDescription>El orden define el recorrido de captura.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-2">
              <ul className="space-y-1 text-sm">
                {builder.sections.map((section) => (
                  <li key={section.key} className="flex items-center gap-2">
                    <span className="flex-1">
                      <span className="font-mono text-xs">{section.key}</span>
                      {section.title && section.title !== section.key ? (
                        <span className="text-muted-foreground ml-1">— {section.title}</span>
                      ) : null}{' '}
                      {section.repeatable ? <Badge variant="outline">repetible</Badge> : null}
                      <span className="text-muted-foreground ml-1 text-xs">
                        {section.fields.length} campos
                      </span>
                    </span>
                    {editable ? (
                      <>
                        <Button
                          size="sm"
                          variant="ghost"
                          aria-label={`Subir ${section.key}`}
                          onClick={() => builder.moveSection(section, -1)}
                        >
                          <ArrowUp aria-hidden className="size-4" />
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          aria-label={`Bajar ${section.key}`}
                          onClick={() => builder.moveSection(section, 1)}
                        >
                          <ArrowDown aria-hidden className="size-4" />
                        </Button>
                        <Button size="sm" variant="outline" onClick={() => builder.editSection(section)}>
                          Editar
                        </Button>
                      </>
                    ) : null}
                  </li>
                ))}
                {builder.sections.length === 0 ? (
                  <li className="text-muted-foreground text-xs">
                    Sin secciones: la captura usa la definición del método directamente.
                  </li>
                ) : null}
              </ul>
              {editable ? (
                <div className="flex flex-wrap gap-2 pt-2">
                  <Button size="sm" variant="outline" onClick={builder.newSection}>
                    <Plus aria-hidden className="size-4" />
                    Nueva sección
                  </Button>
                  <select
                    aria-label="Vincular bloque"
                    className="border-input bg-background h-9 rounded-md border px-2 text-xs"
                    value=""
                    onChange={(event) => event.target.value && builder.bindBlock(event.target.value)}
                  >
                    <option value="">Vincular bloque…</option>
                    {definition.blocks.map((block) => (
                      <option key={block.name} value={block.name}>
                        {block.name}
                      </option>
                    ))}
                  </select>
                </div>
              ) : null}
            </CardContent>
          </Card>

          {draft && editable ? (
            <Card>
              <CardHeader>
                <CardTitle>{draft.id ? 'Editar sección' : 'Nueva sección'}</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div className="space-y-1">
                    <Label htmlFor="s-key">Clave</Label>
                    <Input
                      id="s-key"
                      value={draft.key}
                      onChange={(event) =>
                        builder.setDraft({ ...draft, key: event.target.value })
                      }
                    />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="s-title">Título</Label>
                    <Input
                      id="s-title"
                      value={draft.title}
                      onChange={(event) =>
                        builder.setDraft({ ...draft, title: event.target.value })
                      }
                    />
                  </div>
                </div>
                <div className="space-y-2">
                  <p className="text-sm font-medium">Campos</p>
                  {draft.fields.map((field, index) => (
                    <div
                      key={index}
                      className="border-border grid grid-cols-1 gap-2 rounded-md border p-2 sm:grid-cols-5"
                    >
                      <select
                        aria-label="Variable vinculada"
                        className="border-input bg-background h-9 rounded-md border px-2 text-xs sm:col-span-2"
                        value={field.variable_key}
                        onChange={(event) => {
                          const fields = [...draft.fields];
                          fields[index] = { ...field, variable_key: event.target.value };
                          builder.setDraft({ ...draft, fields });
                        }}
                      >
                        <option value="">— variable —</option>
                        {builder.bindable.map(({ qualified }) => (
                          <option key={qualified} value={qualified}>
                            {qualified}
                          </option>
                        ))}
                      </select>
                      <Input
                        aria-label="Etiqueta"
                        placeholder="Etiqueta"
                        className="h-9 text-xs"
                        value={field.label}
                        onChange={(event) => {
                          const fields = [...draft.fields];
                          fields[index] = { ...field, label: event.target.value };
                          builder.setDraft({ ...draft, fields });
                        }}
                      />
                      <select
                        aria-label="Control"
                        className="border-input bg-background h-9 rounded-md border px-2 text-xs"
                        value={field.control}
                        onChange={(event) => {
                          const fields = [...draft.fields];
                          fields[index] = {
                            ...field,
                            control: event.target.value as typeof field.control,
                          };
                          builder.setDraft({ ...draft, fields });
                        }}
                      >
                        <option value="number">número</option>
                        <option value="text">texto</option>
                        <option value="computed">calculado</option>
                      </select>
                      <div className="flex items-center gap-1">
                        <label className="flex items-center gap-1 text-xs">
                          <input
                            type="checkbox"
                            checked={field.required}
                            onChange={(event) => {
                              const fields = [...draft.fields];
                              fields[index] = { ...field, required: event.target.checked };
                              builder.setDraft({ ...draft, fields });
                            }}
                          />
                          oblig.
                        </label>
                        <Button
                          size="sm"
                          variant="ghost"
                          aria-label="Subir campo"
                          onClick={() => builder.moveField(index, -1)}
                        >
                          <ArrowUp aria-hidden className="size-3" />
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          aria-label="Bajar campo"
                          onClick={() => builder.moveField(index, 1)}
                        >
                          <ArrowDown aria-hidden className="size-3" />
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          aria-label="Quitar campo"
                          onClick={() => builder.removeField(index)}
                        >
                          <Trash2 aria-hidden className="size-3" />
                        </Button>
                      </div>
                    </div>
                  ))}
                  <Button size="sm" variant="outline" onClick={builder.addField}>
                    <Plus aria-hidden className="size-4" />
                    Añadir campo
                  </Button>
                </div>
                <div className="flex gap-2">
                  <Button size="sm" onClick={builder.save} disabled={builder.saving}>
                    {builder.saving ? 'Guardando…' : 'Guardar sección'}
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => builder.setDraft(null)}>
                    Descartar
                  </Button>
                </div>
                {builder.saveError ? (
                  <p role="alert" className="text-destructive text-xs">
                    {String(builder.saveError)}
                  </p>
                ) : null}
              </CardContent>
            </Card>
          ) : null}
        </div>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              Previsualización
              <Button
                size="sm"
                variant={previewMobile ? 'outline' : 'secondary'}
                onClick={() => setPreviewMobile(false)}
              >
                <Monitor aria-hidden className="size-4" />
                Escritorio
              </Button>
              <Button
                size="sm"
                variant={previewMobile ? 'secondary' : 'outline'}
                onClick={() => setPreviewMobile(true)}
              >
                <Smartphone aria-hidden className="size-4" />
                Móvil
              </Button>
            </CardTitle>
            <CardDescription>
              Render real de la configuración guardada (los borradores sin guardar no
              aparecen).
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div
              className={cn(
                'border-border mx-auto rounded-md border p-3',
                previewMobile ? 'max-w-[390px]' : 'w-full',
              )}
            >
              <DynamicForm
                sections={builder.sections}
                scalars={previewScalars}
                rows={{}}
                onScalar={(key, value) =>
                  setPreviewScalars((previous) => ({ ...previous, [key]: value }))
                }
                onCell={() => undefined}
                onAddRow={() => undefined}
                onRemoveRow={() => undefined}
              />
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
