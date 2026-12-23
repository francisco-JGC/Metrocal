import '@/lib/monaco';
import Editor, { type Monaco } from '@monaco-editor/react';
import type { editor, languages, Position } from 'monaco-editor';
import { useQuery } from '@tanstack/react-query';
import 'katex/dist/katex.min.css';
import { Button } from '@/components/ui/button';
import { functionCatalogQuery } from '../api/methods.queries';
import { useFormulaPreview, useFormulaSuggestions } from '../hooks/use-formula-preview';
import type { Variable } from '../api/types';

/** Identificador del lenguaje registrado en Monaco. */
const LANGUAGE_ID = 'metrocal-dsl';

/** Operadores del DSL, mostrados como ayuda. */
const OPERATORS = ['+', '-', '*', '/', '^', '==', '!=', '<', '<=', '>', '>=', 'and', 'or', 'not'];

export interface FormulaEditorProps {
  value: string;
  variables: Variable[];
  currentKey?: string | undefined;
  /** Fórmula original de Excel, cuando exista. */
  originalFormula?: string | undefined;
  readOnly?: boolean;
  onChange: (value: string) => void;
  onSave?: (() => void) | undefined;
  onDiscard?: (() => void) | undefined;
  dirty?: boolean;
  saving?: boolean;
}

/**
 * Editor de fórmulas del DSL.
 *
 * El metrólogo no necesita conocer Rust, Go ni TypeScript: escribe la
 * expresión y ve las variables y funciones disponibles, su representación
 * matemática y la fórmula original de Excel como referencia.
 */
export function FormulaEditor({
  value,
  variables,
  currentKey,
  originalFormula,
  readOnly = false,
  onChange,
  onSave,
  onDiscard,
  dirty = false,
  saving = false,
}: FormulaEditorProps) {
  const { data: catalog } = useQuery(functionCatalogQuery);
  const previewRef = useFormulaPreview(value);
  const suggestions = useFormulaSuggestions(variables, catalog?.items ?? [], currentKey);

  function registerLanguage(monaco: Monaco) {
    const registered = monaco.languages
      .getLanguages()
      .some((language: languages.ILanguageExtensionPoint) => language.id === LANGUAGE_ID);

    if (!registered) {
      monaco.languages.register({ id: LANGUAGE_ID });
      monaco.languages.setMonarchTokensProvider(LANGUAGE_ID, {
        keywords: ['and', 'or', 'not', 'verdadero', 'falso'],
        tokenizer: {
          root: [
            [/"(?:[^"]|"")*"/, 'string'],
            [/\d+(\.\d+)?([eE][+-]?\d+)?/, 'number'],
            [/[A-Za-z_][\w]*(?=\s*\()/, 'type.identifier'],
            [/[A-Za-z_][\w]*/, { cases: { '@keywords': 'keyword', '@default': 'identifier' } }],
            [/[()]/, 'delimiter.parenthesis'],
            [/[+\-*/^<>=!,]/, 'operator'],
          ],
        },
      });
    }

    // Se reinscribe en cada montaje para reflejar las variables de la versión
    // que se está editando.
    monaco.languages.registerCompletionItemProvider(LANGUAGE_ID, {
      provideCompletionItems: (model: editor.ITextModel, position: Position) => {
        const word = model.getWordUntilPosition(position);
        const range = {
          startLineNumber: position.lineNumber,
          endLineNumber: position.lineNumber,
          startColumn: word.startColumn,
          endColumn: word.endColumn,
        };
        return {
          suggestions: [
            ...suggestions.variables.map((variable) => ({
              label: variable.key,
              kind: monaco.languages.CompletionItemKind.Variable,
              detail: `${variable.role}${variable.unit ? ` · ${variable.unit}` : ''}`,
              documentation: variable.description || 'sin descripción',
              insertText: variable.key,
              range,
            })),
            ...suggestions.functions.map((fn) => ({
              label: fn.name,
              kind: monaco.languages.CompletionItemKind.Function,
              detail: `${fn.min_args}${fn.max_args ? `–${fn.max_args}` : '+'} argumentos`,
              documentation: fn.description,
              insertText: `${fn.name}($0)`,
              insertTextRules: monaco.languages.CompletionItemInsertTextRule.InsertAsSnippet,
              range,
            })),
          ],
        };
      },
    });
  }

  return (
    <div className="space-y-3">
      <div className="border-border overflow-hidden rounded-md border">
        <Editor
          height="140px"
          language={LANGUAGE_ID}
          value={value}
          onChange={(next) => onChange(next ?? '')}
          beforeMount={registerLanguage}
          options={{
            readOnly,
            minimap: { enabled: false },
            lineNumbers: 'off',
            fontSize: 14,
            scrollBeyondLastLine: false,
            wordWrap: 'on',
            folding: false,
            renderLineHighlight: 'none',
            overviewRulerLanes: 0,
          }}
        />
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <section>
          <h3 className="text-muted-foreground mb-1 text-xs font-medium">Vista matemática</h3>
          <div
            ref={previewRef}
            className="bg-muted/40 min-h-14 overflow-x-auto rounded-md p-3 text-sm"
          />
        </section>
        <section>
          <h3 className="text-muted-foreground mb-1 text-xs font-medium">
            Fórmula original de Excel
          </h3>
          <pre className="bg-muted/40 min-h-14 overflow-x-auto rounded-md p-3 font-mono text-xs">
            {originalFormula || 'sin fórmula original registrada'}
          </pre>
        </section>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <span className="text-muted-foreground text-xs">
          {suggestions.variables.length} variables y {suggestions.functions.length} funciones ·
          operadores: {OPERATORS.join(' ')}
        </span>
        {onSave ? (
          <div className="ml-auto flex gap-2">
            {dirty && onDiscard ? (
              <Button size="sm" variant="ghost" onClick={onDiscard}>
                Descartar
              </Button>
            ) : null}
            <Button size="sm" onClick={onSave} disabled={saving || !dirty}>
              {saving ? 'Guardando…' : 'Guardar fórmula'}
            </Button>
          </div>
        ) : null}
      </div>
    </div>
  );
}
