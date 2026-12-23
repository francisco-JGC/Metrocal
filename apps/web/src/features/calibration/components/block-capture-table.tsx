import { Plus, Trash2 } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import type { Block, Variable } from '@/features/methods/api/types';
import type { BlockRow } from '../hooks/use-definition-capture';

export interface BlockCaptureTableProps {
  block: Block;
  columns: Variable[];
  /** Etiqueta visible por columna (nombre semántico); por omisión, la clave. */
  labelOf?: (qualified: string, key: string) => string;
  rows: BlockRow[];
  /** Etiqueta por fila (p. ej. posiciones de excentricidad). */
  rowLabels?: string[] | undefined;
  /** Códigos de catálogo sugeridos por columna; devuelve null si no aplica. */
  codeOptions?: ((columnKey: string) => string[] | null) | undefined;
  /** Cuadrícula fija: todas las filas visibles, sin añadir ni quitar. */
  fixedGrid: boolean;
  onCell: (row: number, column: string, value: string) => void;
  onAddRow: () => void;
  onRemoveRow: (row: number) => void;
  disabled?: boolean;
}

/**
 * Captura tabular de un bloque repetible. Las columnas calculadas se muestran
 * como tales y no se pueden editar: un técnico no puede pisar un resultado
 * matemático intermedio. En pantallas pequeñas la tabla se desplaza en
 * horizontal; las celdas fuerzan el teclado numérico.
 */
export function BlockCaptureTable({
  block,
  columns,
  labelOf,
  rows,
  rowLabels,
  codeOptions,
  fixedGrid,
  onCell,
  onAddRow,
  onRemoveRow,
  disabled,
}: BlockCaptureTableProps) {
  const visibleRows = fixedGrid
    ? Array.from({ length: block.min_rows }, (_, index) => rows[index] ?? {})
    : rows;
  const canAdd =
    !fixedGrid && (block.max_rows === undefined || visibleRows.length < (block.max_rows ?? 0));

  return (
    <div className="space-y-2">
      <div className="overflow-x-auto">
        <table className="w-full min-w-max border-collapse text-sm">
          <thead>
            <tr className="border-border border-b text-left">
              <th className="text-muted-foreground w-8 py-1.5 pr-2 font-normal">#</th>
              {columns.map((column) => (
                <th key={column.key} className="py-1.5 pr-3 font-medium">
                  {labelOf ? labelOf(`${block.name}__${column.key}`, column.key) : column.key}
                  {column.unit ? (
                    <span className="text-muted-foreground font-normal"> ({column.unit})</span>
                  ) : null}
                  {column.role !== 'input' ? (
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
            {visibleRows.map((row, index) => (
              <tr key={index} className="border-border/60 border-b">
                <td className="text-muted-foreground py-1 pr-2 text-xs whitespace-nowrap tabular-nums">
                  {rowLabels?.[index] ?? index + 1}
                </td>
                {columns.map((column) => {
                  const options = codeOptions?.(column.key) ?? null;
                  const value = row[column.key] ?? '';
                  const unknown =
                    options !== null && value.trim() !== '' && !options.includes(value.trim());
                  return (
                    <td key={column.key} className="py-1 pr-3">
                      {column.role === 'input' ? (
                        <>
                          <input
                            className={
                              'border-input bg-background h-10 rounded-md border px-2 sm:h-9 ' +
                              (options ? 'w-44 ' : 'w-28 ') +
                              (unknown ? 'border-amber-500' : '')
                            }
                            inputMode={column.data_type === 'text' ? 'text' : 'decimal'}
                            aria-label={`${block.name} fila ${index + 1} ${column.key}`}
                            value={value}
                            list={options ? `codes-${block.name}-${column.key}` : undefined}
                            disabled={disabled}
                            onChange={(event) => onCell(index, column.key, event.target.value)}
                          />
                          {unknown ? (
                            <p className="text-[10px] text-amber-700 dark:text-amber-400">
                              código fuera del catálogo
                            </p>
                          ) : null}
                        </>
                      ) : (
                        <span className="text-muted-foreground">·</span>
                      )}
                    </td>
                  );
                })}
                {!fixedGrid ? (
                  <td className="py-1">
                    <Button
                      size="sm"
                      variant="ghost"
                      aria-label={`Quitar fila ${index + 1} de ${block.name}`}
                      onClick={() => onRemoveRow(index)}
                      disabled={disabled}
                    >
                      <Trash2 aria-hidden className="size-4" />
                    </Button>
                  </td>
                ) : null}
              </tr>
            ))}
            {visibleRows.length === 0 ? (
              <tr>
                <td
                  colSpan={columns.length + 2}
                  className="text-muted-foreground py-3 text-center text-xs"
                >
                  Sin filas: añada los patrones o mediciones de este bloque.
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>
      {columns.map((column) => {
        const options = codeOptions?.(column.key) ?? null;
        if (!options) return null;
        return (
          <datalist key={column.key} id={`codes-${block.name}-${column.key}`} aria-label="códigos del catálogo">
            {options.map((code) => (
              <option key={code} value={code}>{code}</option>
            ))}
          </datalist>
        );
      })}
      {canAdd ? (
        <Button size="sm" variant="outline" onClick={onAddRow} disabled={disabled}>
          <Plus aria-hidden className="size-4" />
          Añadir fila
        </Button>
      ) : null}
    </div>
  );
}
