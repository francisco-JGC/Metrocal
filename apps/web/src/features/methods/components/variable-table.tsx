import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';
import { engineKey } from '../api/engine-values';
import type { Variable, VariableRole } from '../api/types';

/** Etiqueta legible de cada papel. */
const ROLE_LABEL: Record<VariableRole, string> = {
  input: 'entrada',
  constant: 'constante',
  intermediate: 'intermedia',
  result: 'resultado',
};

export interface VariableTableProps {
  variables: Variable[];
  selectedKey: string | null;
  onSelect: (variable: Variable) => void;
}

/**
 * Tabla de variables de una versión.
 *
 * Muestra la procedencia original como evidencia: el metrólogo necesita saber
 * de qué celda del Excel salió cada variable, aunque el motor nunca la use.
 */
export function VariableTable({ variables, selectedKey, onSelect }: VariableTableProps) {
  if (variables.length === 0) {
    return <p className="text-muted-foreground text-sm">Esta versión no tiene variables.</p>;
  }

  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <caption className="sr-only">Variables de la versión del método</caption>
        <thead>
          <tr className="border-border text-muted-foreground border-b text-left text-xs">
            <th scope="col" className="py-2 pr-3 font-medium">
              Variable
            </th>
            <th scope="col" className="py-2 pr-3 font-medium">
              Bloque
            </th>
            <th scope="col" className="py-2 pr-3 font-medium">
              Papel
            </th>
            <th scope="col" className="py-2 pr-3 font-medium">
              Unidad
            </th>
            <th scope="col" className="py-2 pr-3 font-medium">
              Fórmula
            </th>
            <th scope="col" className="py-2 font-medium">
              Origen
            </th>
          </tr>
        </thead>
        <tbody>
          {variables.map((variable) => {
            const qualified = engineKey(variable);
            const selected = qualified === selectedKey;
            return (
              <tr
                key={qualified}
                onClick={() => onSelect(variable)}
                className={cn(
                  'border-border hover:bg-accent/50 cursor-pointer border-b',
                  selected && 'bg-accent',
                )}
              >
                <th scope="row" className="py-2 pr-3 text-left font-mono text-xs font-medium">
                  {variable.key}
                  {variable.pending_approval ? (
                    <Badge variant="warning" className="ml-2">
                      pendiente
                    </Badge>
                  ) : null}
                </th>
                <td className="py-2 pr-3">
                  {variable.block_name ? (
                    <Badge variant="secondary" className="font-mono text-[10px]">
                      {variable.block_name}
                    </Badge>
                  ) : (
                    <span className="text-muted-foreground">—</span>
                  )}
                </td>
                <td className="py-2 pr-3">
                  <Badge variant="outline">{ROLE_LABEL[variable.role]}</Badge>
                </td>
                <td className="text-muted-foreground py-2 pr-3">{variable.unit ?? '—'}</td>
                <td className="py-2 pr-3 font-mono text-xs">
                  {variable.formula ? (
                    <span className="line-clamp-1">{variable.formula}</span>
                  ) : (
                    <span className="text-muted-foreground">—</span>
                  )}
                </td>
                <td className="text-muted-foreground py-2 font-mono text-xs">
                  {variable.provenance?.cell
                    ? `${variable.provenance.sheet}!${variable.provenance.cell}`
                    : '—'}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
