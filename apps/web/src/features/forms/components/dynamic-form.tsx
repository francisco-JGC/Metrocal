import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import type { FormSection } from '@/features/methods/api/types';
import type { BlockRow } from '@/features/calibration/hooks/use-definition-capture';

export interface DynamicFormProps {
  sections: FormSection[];
  scalars: Record<string, string>;
  rows: Record<string, BlockRow[]>;
  onScalar: (key: string, value: string) => void;
  onCell: (block: string, row: number, column: string, value: string) => void;
  onAddRow: (block: string) => void;
  onRemoveRow: (block: string, row: number) => void;
  disabled?: boolean;
}

/** Nombre del bloque al que pertenece una clave calificada, si lo hay. */
function blockOf(variableKey: string): { block: string; column: string } | null {
  const separator = variableKey.indexOf('__');
  if (separator <= 0) return null;
  return { block: variableKey.slice(0, separator), column: variableKey.slice(separator + 2) };
}

/** Evalúa la condición de visibilidad declarada en la configuración. */
function isVisible(
  config: Record<string, unknown> | undefined,
  scalars: Record<string, string>,
): boolean {
  const condition = config?.['visible_if'] as { field?: string; equals?: string } | undefined;
  if (!condition?.field) return true;
  return (scalars[condition.field] ?? '') === (condition.equals ?? '');
}

/**
 * Renderiza un formulario desde su configuración persistida: secciones con
 * campos vinculados a variables del motor y tablas repetibles vinculadas a
 * bloques. Los campos calculados se muestran como solo lectura: el técnico no
 * puede pisar un resultado matemático.
 */
export function DynamicForm({
  sections,
  scalars,
  rows,
  onScalar,
  onCell,
  onAddRow,
  onRemoveRow,
  disabled,
}: DynamicFormProps) {
  return (
    <div className="space-y-5">
      {sections.map((section) => {
        if (!isVisible(undefined, scalars)) return null;
        const fields = [...section.fields].sort((a, b) => a.display_order - b.display_order);
        if (!section.repeatable) {
          return (
            <section key={section.key} className="space-y-3">
              <h2 className="text-sm font-semibold">{section.title || section.key}</h2>
              {section.description ? (
                <p className="text-muted-foreground text-xs">{section.description}</p>
              ) : null}
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {fields.map((field) => {
                  if (!isVisible(field.config, scalars)) return null;
                  const defaultValue = (field.config?.['default'] as string | undefined) ?? '';
                  const value = scalars[field.variable_key] ?? defaultValue;
                  const computed = field.control === 'computed';
                  return (
                    <div key={field.variable_key} className="space-y-1.5">
                      <Label htmlFor={`f-${section.key}-${field.variable_key}`}>
                        {field.label || field.variable_key}
                        {field.unit ? (
                          <span className="text-muted-foreground"> ({field.unit})</span>
                        ) : null}
                        {field.required ? <span className="text-destructive"> *</span> : null}
                      </Label>
                      {computed ? (
                        <p className="text-muted-foreground text-sm">
                          <Badge variant="outline">calculado</Badge> se obtiene al procesar
                        </p>
                      ) : (
                        <Input
                          id={`f-${section.key}-${field.variable_key}`}
                          inputMode={field.control === 'text' ? 'text' : 'decimal'}
                          required={field.required}
                          value={value}
                          disabled={disabled}
                          onChange={(event) => onScalar(field.variable_key, event.target.value)}
                        />
                      )}
                      {field.help_text ? (
                        <p className="text-muted-foreground text-xs">{field.help_text}</p>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            </section>
          );
        }

        // Sección repetible: tabla vinculada a un bloque del motor.
        const binding = fields.map((field) => ({ field, target: blockOf(field.variable_key) }));
        const block = binding.find((entry) => entry.target)?.target?.block;
        if (!block) return null;
        const fixedGrid = section.min_rows > 0 && section.min_rows === section.max_rows;
        const sectionRows = fixedGrid
          ? Array.from({ length: section.min_rows }, (_, index) => rows[block]?.[index] ?? {})
          : (rows[block] ?? []);
        return (
          <section key={section.key} className="space-y-2">
            <h2 className="text-sm font-semibold">{section.title || section.key}</h2>
            <div className="overflow-x-auto">
              <table className="w-full min-w-max border-collapse text-sm">
                <thead>
                  <tr className="border-border border-b text-left">
                    <th className="text-muted-foreground w-8 py-1.5 pr-2 font-normal">#</th>
                    {binding.map(({ field }) => (
                      <th key={field.variable_key} className="py-1.5 pr-3 font-medium">
                        {field.label || field.variable_key}
                        {field.unit ? (
                          <span className="text-muted-foreground font-normal">
                            {' '}
                            ({field.unit})
                          </span>
                        ) : null}
                        {field.control === 'computed' ? (
                          <Badge variant="outline" className="ml-1 text-[10px]">
                            calculada
                          </Badge>
                        ) : null}
                      </th>
                    ))}
                    {!fixedGrid ? <th aria-label="acciones" /> : null}
                  </tr>
                </thead>
                <tbody>
                  {sectionRows.map((row, rowIndex) => (
                    <tr key={rowIndex} className="border-border/60 border-b">
                      <td className="text-muted-foreground py-1 pr-2 tabular-nums">
                        {rowIndex + 1}
                      </td>
                      {binding.map(({ field, target }) => (
                        <td key={field.variable_key} className="py-1 pr-3">
                          {field.control === 'computed' || !target ? (
                            <span className="text-muted-foreground">·</span>
                          ) : (
                            <input
                              className="border-input bg-background h-10 w-28 rounded-md border px-2 sm:h-9"
                              inputMode={field.control === 'text' ? 'text' : 'decimal'}
                              aria-label={`${section.title || block} fila ${rowIndex + 1} ${field.label}`}
                              value={row[target.column] ?? ''}
                              disabled={disabled}
                              onChange={(event) =>
                                onCell(block, rowIndex, target.column, event.target.value)
                              }
                            />
                          )}
                        </td>
                      ))}
                      {!fixedGrid ? (
                        <td className="py-1">
                          <button
                            type="button"
                            className="text-muted-foreground hover:text-destructive px-2 text-xs"
                            onClick={() => onRemoveRow(block, rowIndex)}
                            disabled={disabled}
                          >
                            quitar
                          </button>
                        </td>
                      ) : null}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {!fixedGrid ? (
              <button
                type="button"
                className="border-input hover:bg-accent rounded-md border px-3 py-1.5 text-xs"
                onClick={() => onAddRow(block)}
                disabled={disabled}
              >
                Añadir fila
              </button>
            ) : null}
          </section>
        );
      })}
    </div>
  );
}
