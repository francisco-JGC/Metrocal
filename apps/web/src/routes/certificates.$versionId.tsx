import { useState } from 'react';
import { createFileRoute, Link } from '@tanstack/react-router';
import { useQuery } from '@tanstack/react-query';
import { ArrowDown, ArrowUp, Eye, Plus, Trash2 } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  certificateDraftsQuery,
  certificateProfilesQuery,
  definitionQuery,
  runsQuery,
  useGenerateCertificatePDF,
  useUpsertCertificateProfile,
} from '@/features/methods/api/methods.queries';
import { engineKey } from '@/features/methods/api/engine-values';
import { env } from '@/lib/env';
import { useSession } from '@/features/auth/hooks/use-session';
import type { CertificateBlock, CertificateProfile } from '@/features/methods/api/types';

export const Route = createFileRoute('/certificates/$versionId')({
  loader: ({ context, params }) =>
    context.queryClient.ensureQueryData(definitionQuery(params.versionId)),
  component: CertificateDesignerPage,
});

const BLOCK_TYPES: Array<{ value: CertificateBlock['type']; label: string }> = [
  { value: 'header', label: 'encabezado' },
  { value: 'lab_info', label: 'datos del laboratorio' },
  { value: 'instrument', label: 'datos del instrumento' },
  { value: 'variables', label: 'variables vinculadas' },
  { value: 'points_table', label: 'tabla por punto' },
  { value: 'results_table', label: 'tabla de resultados' },
  { value: 'note', label: 'nota' },
  { value: 'text', label: 'texto' },
  { value: 'footer', label: 'pie de página' },
];

/**
 * Diseñador de certificados por bloques: la configuración se persiste
 * versionada y el renderizador la interpreta sobre una ejecución real. La
 * marca de BORRADOR la impone el renderizador y no es configurable.
 */
function CertificateDesignerPage() {
  const { versionId } = Route.useParams();
  const definition = useQuery(definitionQuery(versionId)).data;
  const profiles = useQuery(certificateProfilesQuery(versionId));
  const runs = useQuery(runsQuery(versionId));
  const save = useUpsertCertificateProfile(versionId);
  const session = useSession();
  const [draft, setDraft] = useState<CertificateProfile | null>(null);
  const [selectedRun, setSelectedRun] = useState('');
  const [selectedProfile, setSelectedProfile] = useState('');
  const effectiveRun = selectedRun || runs.data?.items[0]?.id || '';
  const drafts = useQuery(certificateDraftsQuery(effectiveRun));
  const generate = useGenerateCertificatePDF(effectiveRun);

  if (!definition) return <p className="text-muted-foreground text-sm">Cargando…</p>;

  const editable =
    session.canConfigure &&
    (definition.version.status === 'draft' || definition.version.status === 'in_validation');
  const previewRun = runs.data?.items[0]?.id;
  const variableKeys = definition.variables.map((variable) => engineKey(variable)).sort();

  const updateBlock = (index: number, block: CertificateBlock) => {
    if (!draft) return;
    const blocks = [...draft.blocks];
    blocks[index] = block;
    setDraft({ ...draft, blocks });
  };

  const moveBlock = (index: number, delta: number) => {
    if (!draft) return;
    const target = index + delta;
    if (target < 0 || target >= draft.blocks.length) return;
    const blocks = [...draft.blocks];
    const [moved] = blocks.splice(index, 1);
    if (!moved) return;
    blocks.splice(target, 0, moved);
    setDraft({ ...draft, blocks });
  };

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
        <h1 className="text-lg font-semibold">Diseñador de certificados</h1>
        <p className="text-muted-foreground text-sm">
          Bloques ordenados con vínculos a los resultados de la ejecución. La marca{' '}
          <Badge variant="destructive">BORRADOR</Badge> es obligatoria y no puede quitarse
          desde aquí: solo la validación y aprobación del método la retirará.
        </p>
      </header>

      <Card>
        <CardHeader>
          <CardTitle>Perfiles</CardTitle>
          <CardDescription>
            Un perfil por presentación del certificado. Los cinco perfiles ONA del
            original se incorporarán progresivamente sobre esta base.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-2">
          <ul className="space-y-1 text-sm">
            {(profiles.data?.items ?? []).map((profile) => (
              <li key={profile.name} className="flex items-center gap-2">
                <span className="flex-1 font-mono">{profile.name}</span>
                <span className="text-muted-foreground text-xs">
                  {profile.blocks.length} bloques
                </span>
                {previewRun ? (
                  <Button size="sm" variant="outline" asChild>
                    <a
                      href={`${env.VITE_API_BASE_URL}/v1/runs/${previewRun}/certificate?profile=${encodeURIComponent(profile.name)}`}
                      target="_blank"
                      rel="noreferrer"
                    >
                      <Eye aria-hidden className="size-4" />
                      Previsualizar
                    </a>
                  </Button>
                ) : null}
                {editable ? (
                  <Button size="sm" variant="outline" onClick={() => setDraft(profile)}>
                    Editar
                  </Button>
                ) : null}
              </li>
            ))}
          </ul>
          {editable ? (
            <Button
              size="sm"
              variant="outline"
              onClick={() =>
                setDraft({
                  name: '',
                  title: '',
                  blocks: [
                    { type: 'header', title: definition.method.code },
                    { type: 'points_table', title: 'Resultados por punto de calibración' },
                  ],
                })
              }
            >
              <Plus aria-hidden className="size-4" />
              Nuevo perfil
            </Button>
          ) : null}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Generar y descargar PDF</CardTitle>
          <CardDescription>
            El PDF se genera en el servidor desde la ejecución seleccionada, se persiste
            con su hash SHA-256 y se descarga desde el navegador. Siempre en calidad de
            borrador.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Ejecución"
              className="border-input bg-background h-9 rounded-md border px-2 text-xs"
              value={effectiveRun}
              onChange={(event) => setSelectedRun(event.target.value)}
            >
              {(runs.data?.items ?? []).map((run) => (
                <option key={run.id} value={run.id}>
                  {run.created_at.slice(0, 19).replace('T', ' ')} · {run.id.slice(0, 8)} ·{' '}
                  {run.status}
                </option>
              ))}
            </select>
            <select
              aria-label="Perfil del certificado"
              className="border-input bg-background h-9 rounded-md border px-2 text-xs"
              value={selectedProfile}
              onChange={(event) => setSelectedProfile(event.target.value)}
            >
              <option value="">perfil genérico</option>
              {(profiles.data?.items ?? []).map((profile) => (
                <option key={profile.name} value={profile.name}>
                  {profile.name}
                </option>
              ))}
            </select>
            <Button
              size="sm"
              onClick={() => generate.mutate(selectedProfile)}
              disabled={generate.isPending || !effectiveRun || !session.canOperate}
            >
              {generate.isPending ? 'Generando…' : 'Generar PDF'}
            </Button>
            {effectiveRun ? (
              <Button size="sm" variant="outline" asChild>
                <a
                  href={`${env.VITE_API_BASE_URL}/v1/runs/${effectiveRun}/certificate${selectedProfile ? `?profile=${encodeURIComponent(selectedProfile)}` : ''}`}
                  target="_blank"
                  rel="noreferrer"
                >
                  <Eye aria-hidden className="size-4" />
                  Previsualizar
                </a>
              </Button>
            ) : null}
          </div>
          {generate.isError ? (
            <p role="alert" className="text-destructive text-xs">
              {String(generate.error)}
            </p>
          ) : null}
          <ul className="space-y-1 text-sm">
            {(drafts.data?.items ?? []).map((item) => (
              <li key={item.id} className="flex flex-wrap items-center gap-2">
                <Badge variant="destructive">BORRADOR</Badge>
                <span className="font-mono text-xs">{item.profile}</span>
                <span className="text-muted-foreground text-xs">
                  {item.created_at.slice(0, 19).replace('T', ' ')} ·{' '}
                  {(item.pdf_bytes / 1024).toFixed(0)} KiB · sha256{' '}
                  {item.pdf_sha256.slice(0, 12)}…
                </span>
                <Button size="sm" variant="outline" asChild>
                  <a
                    href={`${env.VITE_API_BASE_URL}/v1/certificate-drafts/${item.id}/pdf`}
                    download
                  >
                    Descargar PDF
                  </a>
                </Button>
              </li>
            ))}
            {drafts.data && drafts.data.items.length === 0 ? (
              <li className="text-muted-foreground text-xs">
                Esta ejecución aún no tiene PDF generados.
              </li>
            ) : null}
          </ul>
        </CardContent>
      </Card>

      {draft && editable ? (
        <Card>
          <CardHeader>
            <CardTitle>{draft.id ? `Editar ${draft.name}` : 'Nuevo perfil'}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <Label htmlFor="p-name">Nombre</Label>
                <Input
                  id="p-name"
                  placeholder="p. ej. +ONA_kg"
                  value={draft.name}
                  onChange={(event) => setDraft({ ...draft, name: event.target.value })}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="p-title">Título del documento</Label>
                <Input
                  id="p-title"
                  value={draft.title ?? ''}
                  onChange={(event) => setDraft({ ...draft, title: event.target.value })}
                />
              </div>
            </div>

            <p className="text-sm font-medium">Bloques (en orden de impresión)</p>
            {draft.blocks.map((block, index) => (
              <div key={index} className="border-border space-y-2 rounded-md border p-2">
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    aria-label="Tipo de bloque"
                    className="border-input bg-background h-9 rounded-md border px-2 text-xs"
                    value={block.type}
                    onChange={(event) =>
                      updateBlock(index, {
                        ...block,
                        type: event.target.value as CertificateBlock['type'],
                      })
                    }
                  >
                    {BLOCK_TYPES.map((type) => (
                      <option key={type.value} value={type.value}>
                        {type.label}
                      </option>
                    ))}
                  </select>
                  <Input
                    aria-label="Título del bloque"
                    placeholder="Título"
                    className="h-9 w-56 text-xs"
                    value={block.title ?? ''}
                    onChange={(event) => updateBlock(index, { ...block, title: event.target.value })}
                  />
                  <Button size="sm" variant="ghost" aria-label="Subir bloque" onClick={() => moveBlock(index, -1)}>
                    <ArrowUp aria-hidden className="size-4" />
                  </Button>
                  <Button size="sm" variant="ghost" aria-label="Bajar bloque" onClick={() => moveBlock(index, 1)}>
                    <ArrowDown aria-hidden className="size-4" />
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    aria-label="Quitar bloque"
                    onClick={() =>
                      setDraft({ ...draft, blocks: draft.blocks.filter((_, i) => i !== index) })
                    }
                  >
                    <Trash2 aria-hidden className="size-4" />
                  </Button>
                </div>
                {['text', 'note', 'footer'].includes(block.type) ? (
                  <Input
                    aria-label="Texto del bloque"
                    placeholder="Texto"
                    className="text-xs"
                    value={block.text ?? ''}
                    onChange={(event) => updateBlock(index, { ...block, text: event.target.value })}
                  />
                ) : null}
                {['variables', 'lab_info', 'instrument'].includes(block.type) ? (
                  <div className="space-y-1">
                    {(block.fields ?? []).map((field, fieldIndex) => (
                      <div key={fieldIndex} className="flex flex-wrap items-center gap-2">
                        <Input
                          aria-label="Etiqueta del campo"
                          placeholder="Etiqueta"
                          className="h-8 w-44 text-xs"
                          value={field.label}
                          onChange={(event) => {
                            const fields = [...(block.fields ?? [])];
                            fields[fieldIndex] = { ...field, label: event.target.value };
                            updateBlock(index, { ...block, fields });
                          }}
                        />
                        <select
                          aria-label="Variable vinculada"
                          className="border-input bg-background h-8 rounded-md border px-2 text-xs"
                          value={field.variable}
                          onChange={(event) => {
                            const fields = [...(block.fields ?? [])];
                            fields[fieldIndex] = { ...field, variable: event.target.value };
                            updateBlock(index, { ...block, fields });
                          }}
                        >
                          <option value="">— variable —</option>
                          {variableKeys.map((key) => (
                            <option key={key} value={key}>
                              {key}
                            </option>
                          ))}
                        </select>
                        <Input
                          aria-label="Decimales"
                          placeholder="dec."
                          className="h-8 w-16 text-xs"
                          inputMode="numeric"
                          value={field.decimals ?? ''}
                          onChange={(event) => {
                            const fields = [...(block.fields ?? [])];
                            const parsed = Number(event.target.value);
                            const { decimals: _previous, ...rest } = field;
                            fields[fieldIndex] =
                              event.target.value === '' || !Number.isFinite(parsed)
                                ? rest
                                : { ...rest, decimals: parsed };
                            updateBlock(index, { ...block, fields });
                          }}
                        />
                        <Input
                          aria-label="Unidad"
                          placeholder="unidad"
                          className="h-8 w-20 text-xs"
                          value={field.unit ?? ''}
                          onChange={(event) => {
                            const fields = [...(block.fields ?? [])];
                            fields[fieldIndex] = { ...field, unit: event.target.value };
                            updateBlock(index, { ...block, fields });
                          }}
                        />
                        <Button
                          size="sm"
                          variant="ghost"
                          aria-label="Quitar campo"
                          onClick={() => {
                            const fields = (block.fields ?? []).filter((_, i) => i !== fieldIndex);
                            updateBlock(index, { ...block, fields });
                          }}
                        >
                          <Trash2 aria-hidden className="size-3" />
                        </Button>
                      </div>
                    ))}
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() =>
                        updateBlock(index, {
                          ...block,
                          fields: [...(block.fields ?? []), { label: '', variable: '' }],
                        })
                      }
                    >
                      <Plus aria-hidden className="size-3" />
                      Añadir campo
                    </Button>
                  </div>
                ) : null}
                <div className="flex flex-wrap items-center gap-2">
                  <Label className="text-xs">Visible si</Label>
                  <select
                    aria-label="Variable de visibilidad"
                    className="border-input bg-background h-8 rounded-md border px-2 text-xs"
                    value={block.visible_if_variable ?? ''}
                    onChange={(event) => {
                      const { visible_if_variable: _v, ...rest } = block;
                      updateBlock(
                        index,
                        event.target.value
                          ? { ...rest, visible_if_variable: event.target.value }
                          : rest,
                      );
                    }}
                  >
                    <option value="">— siempre —</option>
                    {variableKeys.map((key) => (
                      <option key={key} value={key}>
                        {key}
                      </option>
                    ))}
                  </select>
                  {block.visible_if_variable ? (
                    <Input
                      aria-label="Valor esperado"
                      placeholder="= valor"
                      className="h-8 w-28 text-xs"
                      value={block.visible_if_equals ?? ''}
                      onChange={(event) =>
                        updateBlock(index, { ...block, visible_if_equals: event.target.value })
                      }
                    />
                  ) : null}
                </div>
              </div>
            ))}
            <div className="flex flex-wrap gap-2">
              <Button
                size="sm"
                variant="outline"
                onClick={() =>
                  setDraft({ ...draft, blocks: [...draft.blocks, { type: 'variables', fields: [] }] })
                }
              >
                <Plus aria-hidden className="size-4" />
                Añadir bloque
              </Button>
              <Button
                size="sm"
                onClick={() => save.mutate(draft)}
                disabled={save.isPending || !draft.name.trim()}
              >
                {save.isPending ? 'Guardando…' : 'Guardar perfil'}
              </Button>
              <Button size="sm" variant="ghost" onClick={() => setDraft(null)}>
                Descartar
              </Button>
            </div>
            {save.isError ? (
              <p role="alert" className="text-destructive text-xs">
                {String(save.error)}
              </p>
            ) : null}
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}
