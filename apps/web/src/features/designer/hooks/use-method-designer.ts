import { useCallback, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  definitionQuery,
  impactQuery,
  useDeleteBlock,
  useDeleteVariable,
  useUpsertBlock,
  useUpsertVariable,
} from '@/features/methods/api/methods.queries';
import { engineKey } from '@/features/methods/api/engine-values';
import type { Variable, VariableDataType, VariableRole } from '@/features/methods/api/types';

/** Borrador de una variable nueva creada desde el diseñador. */
export interface VariableDraft {
  key: string;
  role: VariableRole;
  dataType: VariableDataType;
  blockName: string;
  formula: string;
  unit: string;
  description: string;
}

const EMPTY_DRAFT: VariableDraft = {
  key: '',
  role: 'input',
  dataType: 'number',
  blockName: '',
  formula: '',
  unit: '',
  description: '',
};

/**
 * Estado y acciones del diseñador visual: crear y borrar bloques, crear
 * variables (globales o columnas), consultar impacto. Todas las operaciones
 * van al backend y quedan auditadas; nada vive solo en el navegador.
 */
export function useMethodDesigner(versionId: string) {
  const definition = useQuery(definitionQuery(versionId));
  const upsertBlock = useUpsertBlock(versionId);
  const deleteBlock = useDeleteBlock(versionId);
  const upsertVariable = useUpsertVariable(versionId);
  const deleteVariable = useDeleteVariable(versionId);

  const [selected, setSelected] = useState<string | null>(null);
  const [focused, setFocused] = useState<string | null>(null);
  const [draft, setDraft] = useState<VariableDraft>(EMPTY_DRAFT);

  const variables = useMemo(() => definition.data?.variables ?? [], [definition.data?.variables]);

  const selectedVariable = useMemo(
    () => variables.find((variable) => engineKey(variable) === selected) ?? null,
    [variables, selected],
  );

  const impact = useQuery(
    impactQuery(versionId, selectedVariable?.key ?? '', selectedVariable?.block_name ?? ''),
  );

  const editable = useMemo(() => {
    const status = definition.data?.version.status;
    return status === 'draft' || status === 'in_validation';
  }, [definition.data?.version.status]);

  const createBlock = useCallback(
    (name: string, maxRows: number, description: string) => {
      upsertBlock.mutate({
        name,
        min_rows: 0,
        max_rows: maxRows,
        description,
        display_order: definition.data?.blocks.length ?? 0,
      });
    },
    [upsertBlock, definition.data?.blocks.length],
  );

  const saveDraft = useCallback(() => {
    const variable: Variable = {
      key: draft.key.trim(),
      role: draft.role,
      data_type: draft.dataType,
      required: false,
      pending_approval: true,
      display_order: variables.length + 1,
      description: draft.description,
    };
    if (draft.blockName) variable.block_name = draft.blockName;
    if (draft.unit) variable.unit = draft.unit;
    if (draft.role !== 'input') variable.formula = draft.formula;
    upsertVariable.mutate(variable, { onSuccess: () => setDraft(EMPTY_DRAFT) });
  }, [draft, variables.length, upsertVariable]);

  return {
    definition,
    variables,
    editable,
    selected,
    selectedVariable,
    select: setSelected,
    focused,
    setFocused,
    impact,
    draft,
    setDraft,
    saveDraft,
    savingDraft: upsertVariable.isPending,
    draftError: upsertVariable.error,
    createBlock,
    creatingBlock: upsertBlock.isPending,
    deleteBlock,
    deleteVariable,
  };
}
