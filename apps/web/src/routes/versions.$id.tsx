import { createFileRoute, Link } from '@tanstack/react-router';
import { ClipboardList, Copy, FlaskConical, Workflow } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { definitionQuery, useCloneVersion } from '@/features/methods/api/methods.queries';
import { useSession } from '@/features/auth/hooks/use-session';
import { useNavigate } from '@tanstack/react-router';
import { useVersionEditor } from '@/features/methods/hooks/use-version-editor';
import { FormulaEditor } from '@/features/methods/components/formula-editor';
import { ValidationReport } from '@/features/methods/components/validation-report';
import { VariableTable } from '@/features/methods/components/variable-table';
import { FormulaTester } from '@/features/methods/components/formula-tester';
import { ApplyTemplateControl } from '@/features/methods/components/apply-template';

export const Route = createFileRoute('/versions/$id')({
  loader: ({ context, params }) => context.queryClient.ensureQueryData(definitionQuery(params.id)),
  component: VersionEditorPage,
});

/** Pantalla de edición de una versión. Solo compone; la lógica está en el hook. */
function VersionEditorPage() {
  const { id } = Route.useParams();
  const editor = useVersionEditor(id);
  const session = useSession();
  const clone = useCloneVersion(id);
  const navigate = useNavigate();
  const definition = editor.definition.data;

  function cloneVersion() {
    const label = window.prompt('Etiqueta de la nueva versión:');
    if (!label) return;
    clone.mutate(
      { label },
      {
        onSuccess: (version) => {
          void navigate({ to: '/versions/$id', params: { id: version.id } });
        },
      },
    );
  }

  if (editor.definition.isPending) {
    return <p className="text-muted-foreground text-sm">Cargando definición…</p>;
  }
  if (editor.definition.isError || !definition) {
    return (
      <p role="alert" className="text-destructive text-sm">
        No fue posible cargar la definición de la versión.
      </p>
    );
  }

  const { selected } = editor;

  return (
    <div className="space-y-5">
      <header className="space-y-1">
        <Link
          to="/methods/$code"
          params={{ code: definition.method.code }}
          className="text-muted-foreground text-xs hover:underline"
        >
          ← {definition.method.code}
        </Link>
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="text-lg font-semibold">{definition.version.label}</h1>
          <Badge variant={editor.editable ? 'secondary' : 'success'}>
            {definition.version.status}
          </Badge>
          {!editor.editable ? (
            <span className="text-muted-foreground text-xs">
              versión inmutable: clónela para modificarla
            </span>
          ) : null}
        </div>
        <p className="text-muted-foreground text-sm">
          {definition.variables.length} variables · {definition.blocks.length} bloques ·{' '}
          {definition.reference_tables.length} tablas de referencia · política{' '}
          {String(definition.version.numeric_policy['id'] ?? 'sin declarar')}
        </p>
      </header>

      {/* Trabajo diario: una sola acción principal. */}
      <Card>
        <CardHeader>
          <CardTitle>Calibrar con este método</CardTitle>
          <CardDescription>
            Tome los datos paso a paso, procese con el motor y genere el certificado
            (borrador) al final del recorrido. La hoja de anotación es el formulario de
            papel para el trabajo en campo.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap gap-2">
          <Button asChild>
            <Link to="/calibrate/$versionId" params={{ versionId: id }}>
              <ClipboardList aria-hidden />
              Capturar calibración
            </Link>
          </Button>
          <Button variant="outline" asChild>
            <Link to="/annotation/$versionId" params={{ versionId: id }}>
              Hoja de anotación (papel)
            </Link>
          </Button>
        </CardContent>
      </Card>

      {session.canConfigure ? (
        <Card>
          <CardHeader>
            <CardTitle>Mantenimiento del método</CardTitle>
            <CardDescription>
              Para el metrólogo: comprender el método y editar sus datos y parámetros,
              sin tocar ninguna fórmula.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-wrap gap-2">
            <Button size="sm" variant="outline" asChild>
              <Link to="/subprocess/$versionId" params={{ versionId: id }}>
                El método por subprocesos
              </Link>
            </Button>
            <Button size="sm" variant="outline" asChild>
              <Link to="/tables/$versionId" params={{ versionId: id }}>
                Datos del método (catálogos)
              </Link>
            </Button>
            <Button size="sm" variant="outline" asChild>
              <Link to="/parameters/$versionId" params={{ versionId: id }}>
                Parámetros (constantes)
              </Link>
            </Button>
            <Button size="sm" variant="outline" asChild>
              <Link to="/laboratory/$id" params={{ id }}>
                <FlaskConical aria-hidden />
                Laboratorio de pruebas
              </Link>
            </Button>
          </CardContent>
        </Card>
      ) : null}

      {session.canConfigure ? (
        <details className="border-border rounded-lg border">
          <summary className="cursor-pointer px-4 py-3 text-sm font-semibold">
            Configuración avanzada (construcción del método)
            <span className="text-muted-foreground ml-2 text-xs font-normal">
              diseñador, formularios, certificados, fórmulas, plantillas — se usa al montar
              el método, no en el día a día
            </span>
          </summary>
          <div className="space-y-5 border-t p-4">
            <div className="flex flex-wrap gap-2">
              <Button
                size="sm"
                variant="outline"
                onClick={() => editor.validate.mutate()}
                disabled={editor.validate.isPending}
              >
                <Workflow aria-hidden />
                {editor.validate.isPending ? 'Validando…' : 'Validar en el motor'}
              </Button>
              <Button size="sm" variant="outline" asChild>
                <Link to="/designer/$versionId" params={{ versionId: id }}>
                  <Workflow aria-hidden />
                  Diseñador visual
                </Link>
              </Button>
              <Button size="sm" variant="outline" asChild>
                <Link to="/forms/$versionId" params={{ versionId: id }}>
                  Formularios de captura
                </Link>
              </Button>
              <Button size="sm" variant="outline" asChild>
                <Link to="/certificates/$versionId" params={{ versionId: id }}>
                  Diseño de certificados
                </Link>
              </Button>
              <Button size="sm" variant="outline" onClick={cloneVersion} disabled={clone.isPending}>
                <Copy aria-hidden />
                {clone.isPending ? 'Clonando…' : 'Clonar versión'}
              </Button>
            </div>

            {editor.validate.data ? <ValidationReport report={editor.validate.data} /> : null}

            {editor.editable ? <ApplyTemplateControl versionId={id} /> : null}

            <Card>
              <CardHeader>
                <CardTitle>Variables</CardTitle>
                <CardDescription>
                  Seleccione una variable derivada para editar su fórmula.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <VariableTable
                  variables={editor.variables}
                  selectedKey={editor.selectedQualifiedKey}
                  onSelect={editor.select}
                />
              </CardContent>
            </Card>

      {selected ? (
        <Card>
          <CardHeader>
            <CardTitle className="flex flex-wrap items-center gap-2">
              <span className="font-mono text-sm">{selected.key}</span>
              <Badge variant="outline">{selected.role}</Badge>
              {selected.unit ? <Badge variant="secondary">{selected.unit}</Badge> : null}
              {selected.pending_approval ? (
                <Badge variant="warning">regla pendiente de aprobación</Badge>
              ) : null}
            </CardTitle>
            <CardDescription>
              {selected.description || 'sin descripción'}
              {selected.provenance?.cell
                ? ` · origen: ${selected.provenance.sheet}!${selected.provenance.cell}`
                : null}
            </CardDescription>
          </CardHeader>
          <CardContent>
            {selected.role === 'input' || selected.role === 'constant' ? (
              <p className="text-muted-foreground text-sm">
                Esta variable no se calcula: su valor se captura o se declara.
              </p>
            ) : (
              <FormulaEditor
                value={editor.draftFormula}
                variables={editor.variables}
                currentKey={selected.key}
                originalFormula={selected.provenance?.note}
                readOnly={!editor.editable}
                dirty={editor.dirty}
                onChange={editor.setDraftFormula}
                onSave={editor.editable ? editor.saveFormula : undefined}
                onDiscard={editor.editable ? editor.discardChanges : undefined}
                saving={editor.saving}
              />
            )}
            {selected.role !== 'input' && selected.role !== 'constant' ? (
              <div className="mt-3">
                <FormulaTester
                  versionId={id}
                  formula={editor.draftFormula}
                  savedFormula={selected.formula ?? ''}
                />
              </div>
            ) : null}
            {editor.saveError ? (
              <p role="alert" className="text-destructive mt-2 text-sm">
                No fue posible guardar: {String(editor.saveError)}
              </p>
            ) : null}
          </CardContent>
        </Card>
      ) : null}
          </div>
        </details>
      ) : null}
    </div>
  );
}
