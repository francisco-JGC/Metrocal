import { useCallback, useMemo, useState } from 'react';
import { definitionQuery, useUpsertVariable, useValidateVersion } from '../api/methods.queries';
import { useQuery } from '@tanstack/react-query';
import { engineKey } from '../api/engine-values';
import type { Variable } from '../api/types';

/** Referencia estable para cuando todavía no hay datos. */
const EMPTY_VARIABLES: Variable[] = [];

/**
 * Estado y acciones de la edición de una versión de método.
 *
 * Concentra aquí la lógica para que la pantalla solo renderice: qué variable
 * está seleccionada, qué fórmula se está editando, si la versión admite
 * cambios y cómo se guarda o valida.
 */
export function useVersionEditor(versionId: string) {
  const definition = useQuery(definitionQuery(versionId));
  const upsert = useUpsertVariable(versionId);
  const validate = useValidateVersion(versionId);

  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [draftFormula, setDraftFormula] = useState('');

  // Se memoiza la referencia: `?? []` crearía un array nuevo en cada render
  // e invalidaría todo lo que dependa de él.
  const variables = useMemo(
    () => definition.data?.variables ?? EMPTY_VARIABLES,
    [definition.data?.variables],
  );

  // La identidad de una columna de bloque es (bloque, clave): la selección
  // usa el nombre calificado para no confundir columnas homónimas.
  const selected = useMemo(
    () => variables.find((variable) => engineKey(variable) === selectedKey) ?? null,
    [variables, selectedKey],
  );

  /** Una versión aprobada es inmutable: solo se clona. */
  const editable = useMemo(() => {
    const status = definition.data?.version.status;
    return status === 'draft' || status === 'in_validation';
  }, [definition.data?.version.status]);

  /** Indica si la fórmula en edición difiere de la guardada. */
  const dirty = useMemo(
    () => selected !== null && draftFormula !== (selected.formula ?? ''),
    [selected, draftFormula],
  );

  const select = useCallback((variable: Variable) => {
    setSelectedKey(engineKey(variable));
    setDraftFormula(variable.formula ?? '');
  }, []);

  const saveFormula = useCallback(() => {
    if (!selected || !editable) return;
    upsert.mutate({ ...selected, formula: draftFormula });
  }, [selected, editable, draftFormula, upsert]);

  const discardChanges = useCallback(() => {
    setDraftFormula(selected?.formula ?? '');
  }, [selected]);

  return {
    definition,
    variables,
    selected,
    selectedQualifiedKey: selectedKey,
    draftFormula,
    setDraftFormula,
    select,
    saveFormula,
    discardChanges,
    dirty,
    editable,
    saving: upsert.isPending,
    saveError: upsert.error,
    validate,
  };
}
