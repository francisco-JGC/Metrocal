import { useMemo, useState } from 'react';
import { createFileRoute, Link } from '@tanstack/react-router';
import { useQuery } from '@tanstack/react-query';
import { Plus, Save, Trash2 } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import {
  definitionQuery,
  useUpsertReferenceTable,
} from '@/features/methods/api/methods.queries';
import { TABLE_COLUMNS, tableColumnLabel } from '@/features/methods/semantics.gen';
import { useSession } from '@/features/auth/hooks/use-session';
import { savingToast } from '@/lib/feedback';
import type { ReferenceTable } from '@/features/methods/api/types';

export const Route = createFileRoute('/tables/$versionId')({
  loader: ({ context, params }) =>
    context.queryClient.ensureQueryData(definitionQuery(params.versionId)),
  component: TablesPage,
});

/** Celda editable: el valor crudo y, si el usuario la tocó, su texto nuevo. */
type CellDraft = { original: unknown; text: string; touched: boolean };

/** Texto editable de una celda cruda; una celda vacía es un dato ausente. */
function cellText(value: unknown): string {
  if (value === null || value === undefined) return '';
  if (typeof value === 'boolean') return value ? 'verdadero' : 'falso';
  return String(value);
}

/**
 * Interpreta lo que el usuario escribió, conservando la regla dura del motor:
 * **una celda vacía es un dato ausente (`null`), jamás un cero**. Si la celda
 * original era texto, sigue siendo texto (un código "007" no se convierte en
 * el número 7); en el resto de casos, lo numérico se guarda como número.
 */
function parseCell(draft: CellDraft): unknown {
  if (!draft.touched) return draft.original;
  const text = draft.text.trim();
  if (text === '') return null;
  if (text === 'verdadero' || text === 'falso') return text === 'verdadero';
  const wasText = typeof draft.original === 'string';
  const parsed = Number(text);
  if (!wasText && Number.isFinite(parsed)) return parsed;
  return text;
}

/**
 * Relaciones que la CABECERA del libro original declara entre columnas del
 * catálogo de masas. Solo producen AVISOS: la plataforma nunca corrige un
 * dato en silencio (la celda puede ser legítimamente distinta, por ejemplo
 * por venir del certificado del patrón; la discrepancia se registra).
 */
const CATALOG_RULES: Array<{
  column: number;
  label: string;
  expected: (row: unknown[]) => number | null;
}> = [
  // mc = mN + δmc (columnas 5 y 6 → 7, base 1)
  {
    column: 7,
    label: 'mc = mN + δmc',
    expected: (row) => addIfNumbers(row[4], row[5]),
  },
  // Dmax = 4/3 · mpe (columna 12 → 9)
  {
    column: 9,
    label: 'Dmax = 4/3 · mpe',
    expected: (row) => (typeof row[11] === 'number' ? (4 / 3) * row[11] : null),
  },
  // u(δmD) = Dmax / √3 (columna 9 → 10)
  {
    column: 10,
    label: 'u(δmD) = Dmax/√3',
    expected: (row) => (typeof row[8] === 'number' ? row[8] / Math.sqrt(3) : null),
  },
  // Cota superior mN + (mpe − U95) (columnas 5, 12, 8 → 18)
  {
    column: 18,
    label: 'mN + (mpe − U95)',
    expected: (row) => boundIfNumbers(row[4], row[11], row[7], +1),
  },
  // Cota inferior mN − (mpe − U95) (columnas 5, 12, 8 → 19)
  {
    column: 19,
    label: 'mN − (mpe − U95)',
    expected: (row) => boundIfNumbers(row[4], row[11], row[7], -1),
  },
];

function addIfNumbers(a: unknown, b: unknown): number | null {
  return typeof a === 'number' && typeof b === 'number' ? a + b : null;
}

function boundIfNumbers(mn: unknown, mpe: unknown, u95: unknown, sign: 1 | -1): number | null {
  if (typeof mn !== 'number' || typeof mpe !== 'number' || typeof u95 !== 'number') return null;
  return mn + sign * (mpe - u95);
}

/** Desviación relativa tolerada antes de avisar (ruido de binary64). */
const RULE_TOLERANCE = 1e-9;

function ruleWarnings(tableName: string, rows: unknown[][]): string[] {
  if (tableName !== 'tblbd_patronmasa') return [];
  const warnings: string[] = [];
  rows.forEach((row, index) => {
    for (const rule of CATALOG_RULES) {
      const held = row[rule.column - 1];
      const expected = rule.expected(row);
      if (typeof held !== 'number' || expected === null) continue;
      const scale = Math.max(1, Math.abs(expected));
      if (Math.abs(held - expected) > RULE_TOLERANCE * scale) {
        warnings.push(
          `Fila ${index + 1}: la columna «${tableColumnLabel(tableName, rule.column - 1, `c${rule.column}`)}» ` +
            `no cumple ${rule.label} (vale ${held}, la regla da ${expected}). ` +
            'Revise el certificado del patrón; la plataforma no corrige datos sola.',
        );
      }
    }
  });
  return warnings;
}

/**
 * Editor de los DATOS del método: las tablas de referencia como rejilla, sin
 * una sola fórmula a la vista. Cambiar una tabla cambia resultados, por eso
 * la versión de los datos debe cambiar con ellas y todo queda auditado.
 */
function TablesPage() {
  const { versionId } = Route.useParams();
  const session = useSession();
  const definition = useQuery(definitionQuery(versionId)).data;
  const upsert = useUpsertReferenceTable(versionId);

  const [selected, setSelected] = useState('');
  const [drafts, setDrafts] = useState<CellDraft[][]>([]);
  const [tableVersion, setTableVersion] = useState('');
  const [loadedFor, setLoadedFor] = useState('');
  const [newTableName, setNewTableName] = useState('');
  const [newTableColumns, setNewTableColumns] = useState('3');
  const [saved, setSaved] = useState('');

  const editable =
    session.canConfigure &&
    (definition?.version.status === 'draft' || definition?.version.status === 'in_validation');

  const table = useMemo(
    () => definition?.reference_tables.find((candidate) => candidate.name === selected),
    [definition?.reference_tables, selected],
  );

  // Carga perezosa del borrador al elegir tabla (y tras cada guardado).
  if (table && loadedFor !== `${table.name}@${table.table_version}`) {
    setDrafts(
      table.rows.map((row) =>
        row.map((cell) => ({ original: cell, text: cellText(cell), touched: false })),
      ),
    );
    setTableVersion(table.table_version);
    setLoadedFor(`${table.name}@${table.table_version}`);
  }

  if (!definition) return <p className="text-muted-foreground text-sm">Cargando…</p>;

  const width = table?.columns.length ?? 0;
  const touched = drafts.some((row) => row.some((cell) => cell.touched));
  const rowsChanged = touched || (table ? drafts.length !== table.rows.length : false);
  const parsedRows = drafts.map((row) => row.map(parseCell));
  const warnings = table ? ruleWarnings(table.name, parsedRows) : [];
  const labels = table ? (TABLE_COLUMNS[table.name] ?? null) : null;

  const addRow = () => {
    setDrafts((current) => [
      ...current,
      Array.from({ length: width }, () => ({ original: null, text: '', touched: true })),
    ]);
  };
  const removeRow = (index: number) => {
    setDrafts((current) => current.filter((_, rowIndex) => rowIndex !== index));
  };
  const editCell = (rowIndex: number, columnIndex: number, text: string) => {
    setDrafts((current) =>
      current.map((row, r) =>
        r === rowIndex
          ? row.map((cell, c) => (c === columnIndex ? { ...cell, text, touched: true } : cell))
          : row,
      ),
    );
  };

  const save = (target: ReferenceTable) => {
    setSaved('');
    const feedback = savingToast('Guardando tabla…');
    upsert.mutate(
      {
        ...target,
        table_version: tableVersion.trim() || target.table_version,
        rows: parsedRows,
      },
      {
        onSuccess: () => {
          feedback.success(`Tabla ${target.name} guardada.`);
          setSaved(target.name);
          setLoadedFor('');
        },
        onError: (error) => feedback.error(error),
      },
    );
  };

  const createTable = () => {
    const name = newTableName.trim().toLowerCase();
    const count = Math.max(1, Math.min(40, Number(newTableColumns) || 1));
    if (!name) return;
    upsert.mutate(
      {
        name,
        table_version: 'v1',
        columns: Array.from({ length: count }, (_, index) => ({ name: `c${index + 1}` })),
        rows: [],
      },
      {
        onSuccess: () => {
          setNewTableName('');
          setSelected(name);
          setLoadedFor('');
        },
      },
    );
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
        <h1 className="text-lg font-semibold">Datos del método</h1>
        <p className="text-muted-foreground text-sm">
          Catálogos y tablas que usan los cálculos, editables como datos: sin fórmulas. Una celda
          vacía es un dato ausente, nunca un cero. Cambiar una tabla cambia resultados: déle una
          versión nueva a los datos al guardarlos.
        </p>
        {!editable ? (
          <p className="text-sm text-amber-700 dark:text-amber-400">
            Esta versión no es editable ({definition.version.status}); para cambiar sus datos,
            clónela primero.
          </p>
        ) : null}
      </header>

      <div className="flex flex-wrap items-end gap-3">
        <div className="space-y-1 text-sm">
          <Label htmlFor="table-picker" className="text-muted-foreground text-xs">
            Tabla
          </Label>
          <select
            id="table-picker"
            className="border-input bg-background rounded-md border px-3 py-2 text-sm"
            value={selected}
            onChange={(event) => {
              setSelected(event.target.value);
              setLoadedFor('');
            }}
          >
            <option value="">— elija una tabla —</option>
            {definition.reference_tables.map((candidate) => (
              <option key={candidate.name} value={candidate.name}>
                {candidate.name} ({candidate.rows.length} filas)
              </option>
            ))}
          </select>
        </div>
        {editable ? (
          <div className="flex items-end gap-2">
            <div className="space-y-1 text-sm">
              <Label htmlFor="new-table-name" className="text-muted-foreground text-xs">
                Nueva tabla
              </Label>
              <Input
                id="new-table-name"
                value={newTableName}
                onChange={(event) => setNewTableName(event.target.value)}
                placeholder="nombre_en_minusculas"
                className="w-48"
              />
            </div>
            <div className="space-y-1 text-sm">
              <Label htmlFor="new-table-columns" className="text-muted-foreground text-xs">
                Columnas
              </Label>
              <Input
                id="new-table-columns"
                value={newTableColumns}
                onChange={(event) => setNewTableColumns(event.target.value)}
                className="w-16"
                inputMode="numeric"
              />
            </div>
            <Button size="sm" variant="outline" onClick={createTable} disabled={upsert.isPending}>
              <Plus aria-hidden /> Crear tabla
            </Button>
          </div>
        ) : null}
      </div>

      {table ? (
        <Card>
          <CardHeader>
            <CardTitle className="flex flex-wrap items-center gap-2 text-base">
              {table.name}
              <Badge variant="outline">{drafts.length} filas</Badge>
              {table.provenance ? (
                <span className="text-muted-foreground text-xs font-normal">
                  origen: {table.provenance}
                </span>
              ) : null}
            </CardTitle>
            <div className="flex flex-wrap items-end gap-3">
              <div className="space-y-1 text-sm">
                <Label htmlFor="table-version" className="text-muted-foreground text-xs">
                  Versión de los datos
                </Label>
                <Input
                  id="table-version"
                  value={tableVersion}
                  onChange={(event) => setTableVersion(event.target.value)}
                  className="w-56"
                  disabled={!editable}
                />
              </div>
              {editable ? (
                <>
                  <Button size="sm" variant="outline" onClick={addRow}>
                    <Plus aria-hidden /> Añadir fila
                  </Button>
                  <Button
                    size="sm"
                    onClick={() => save(table)}
                    disabled={upsert.isPending || !rowsChanged}
                  >
                    <Save aria-hidden />
                    {upsert.isPending ? 'Guardando…' : 'Guardar tabla'}
                  </Button>
                </>
              ) : null}
              {saved === table.name ? (
                <Badge variant="outline" className="text-green-700 dark:text-green-400">
                  guardada
                </Badge>
              ) : null}
            </div>
            {rowsChanged && tableVersion.trim() === table.table_version ? (
              <p className="text-xs text-amber-700 dark:text-amber-400">
                Los datos cambiaron pero la versión de los datos sigue siendo «
                {table.table_version}». Dos ejecuciones con tablas distintas no son comparables:
                indique una versión nueva.
              </p>
            ) : null}
            {upsert.isError ? (
              <p className="text-destructive text-xs">{String(upsert.error)}</p>
            ) : null}
          </CardHeader>
          <CardContent className="space-y-3">
            {warnings.length > 0 ? (
              <div className="rounded-md border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900 dark:border-amber-700 dark:bg-amber-950 dark:text-amber-200">
                <p className="font-medium">
                  Avisos de consistencia (reglas declaradas por el libro original; la plataforma
                  no corrige datos por su cuenta):
                </p>
                <ul className="mt-1 list-disc space-y-1 pl-4">
                  {warnings.slice(0, 8).map((warning) => (
                    <li key={warning}>{warning}</li>
                  ))}
                  {warnings.length > 8 ? <li>… y {warnings.length - 8} avisos más.</li> : null}
                </ul>
              </div>
            ) : null}
            <div className="overflow-x-auto">
              <table className="w-full min-w-max border-collapse text-xs">
                <thead>
                  <tr>
                    <th className="text-muted-foreground p-1 text-left font-normal">fila</th>
                    {table.columns.map((column, index) => {
                      const name = String(column.name ?? `c${index + 1}`);
                      const label = tableColumnLabel(table.name, index, name);
                      const unit = labels?.[index]?.[1];
                      const rule = labels?.[index]?.[2];
                      return (
                        <th key={name} className="p-1 text-left align-bottom font-medium">
                          <span title={rule ? `Columna calculada en el original: ${rule}` : name}>
                            {label}
                            {unit ? (
                              <span className="text-muted-foreground font-normal"> ({unit})</span>
                            ) : null}
                            {rule ? <span className="text-muted-foreground"> ✎</span> : null}
                          </span>
                        </th>
                      );
                    })}
                    {editable ? (
                      <th>
                        <span className="sr-only">acciones</span>
                      </th>
                    ) : null}
                  </tr>
                </thead>
                <tbody>
                  {drafts.map((row, rowIndex) => (
                    // Las filas no tienen identidad propia: el índice es la clave.
                    // eslint-disable-next-line react/no-array-index-key
                    <tr key={rowIndex} className="border-border border-t">
                      <td className="text-muted-foreground p-1">{rowIndex + 1}</td>
                      {row.map((cell, columnIndex) => (
                        // eslint-disable-next-line react/no-array-index-key
                        <td key={columnIndex} className="p-0.5">
                          <Input
                            aria-label={`fila ${rowIndex + 1} columna ${columnIndex + 1}`}
                            value={cell.text}
                            onChange={(event) => editCell(rowIndex, columnIndex, event.target.value)}
                            disabled={!editable}
                            className="h-7 min-w-24 px-2 text-xs"
                          />
                        </td>
                      ))}
                      {editable ? (
                        <td className="p-0.5">
                          <Button
                            size="sm"
                            variant="ghost"
                            aria-label={`eliminar fila ${rowIndex + 1}`}
                            onClick={() => removeRow(rowIndex)}
                          >
                            <Trash2 aria-hidden className="size-3.5" />
                          </Button>
                        </td>
                      ) : null}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {drafts.length === 0 ? (
              <p className="text-muted-foreground text-sm">La tabla no tiene filas.</p>
            ) : null}
          </CardContent>
        </Card>
      ) : (
        <p className="text-muted-foreground text-sm">
          Elija una tabla para ver y editar sus datos.
        </p>
      )}
    </div>
  );
}
