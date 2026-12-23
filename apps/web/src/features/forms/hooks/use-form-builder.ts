import { useCallback, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiRequest } from '@/lib/api-client';
import { definitionQuery } from '@/features/methods/api/methods.queries';
import { engineKey } from '@/features/methods/api/engine-values';
import type { FormField, FormSection } from '@/features/methods/api/types';

/** Borrador local de una sección en edición. */
export type SectionDraft = Omit<FormSection, 'id' | 'fields'> & {
  id?: string;
  fields: Array<Omit<FormField, 'id' | 'section_id'>>;
};

function blankField(order: number): SectionDraft['fields'][number] {
  return {
    variable_key: '',
    label: '',
    control: 'number',
    required: false,
    display_order: order,
    config: {},
  };
}

/**
 * Diseñador de formularios: edita secciones y campos vinculados a variables y
 * bloques del motor, y los persiste versionados por la API. La vinculación a
 * un bloque genera una sección repetible con sus columnas.
 */
export function useFormBuilder(versionId: string) {
  const queryClient = useQueryClient();
  const definition = useQuery(definitionQuery(versionId));
  const [draft, setDraft] = useState<SectionDraft | null>(null);

  const save = useMutation({
    mutationFn: (section: SectionDraft) =>
      apiRequest<FormSection>(`/v1/versions/${versionId}/sections`, {
        method: 'PUT',
        body: section,
      }),
    onSuccess: () => {
      setDraft(null);
      void queryClient.invalidateQueries({ queryKey: ['versions', versionId] });
    },
  });

  const sections = useMemo(
    () =>
      [...(definition.data?.sections ?? [])].sort((a, b) => a.display_order - b.display_order),
    [definition.data?.sections],
  );

  /** Variables vinculables: entradas escalares y columnas de bloque. */
  const bindable = useMemo(
    () =>
      (definition.data?.variables ?? []).map((variable) => ({
        variable,
        qualified: engineKey(variable),
      })),
    [definition.data?.variables],
  );

  const editSection = useCallback((section: FormSection) => {
    setDraft({
      ...section,
      fields: section.fields.map(({ id: _id, section_id: _sid, ...field }) => field),
    });
  }, []);

  const newSection = useCallback(() => {
    setDraft({
      key: '',
      title: '',
      description: '',
      repeatable: false,
      min_rows: 0,
      max_rows: 0,
      display_order: sections.length,
      fields: [blankField(0)],
    });
  }, [sections.length]);

  /** Genera una sección repetible desde un bloque: una columna por campo. */
  const bindBlock = useCallback(
    (blockName: string) => {
      const data = definition.data;
      if (!data) return;
      const block = data.blocks.find((candidate) => candidate.name === blockName);
      if (!block) return;
      const columns = data.variables.filter((variable) => variable.block_name === blockName);
      setDraft({
        key: `tabla_${blockName}`,
        title: block.description || blockName,
        description: '',
        repeatable: true,
        min_rows: block.min_rows,
        max_rows: block.max_rows ?? 0,
        display_order: sections.length,
        fields: columns.map((column, index) => ({
          variable_key: `${blockName}__${column.key}`,
          label: column.key,
          control:
            column.role === 'input'
              ? column.data_type === 'text'
                ? ('text' as const)
                : ('number' as const)
              : ('computed' as const),
          ...(column.unit ? { unit: column.unit } : {}),
          required: false,
          display_order: index,
          config: {},
        })),
      });
    },
    [definition.data, sections.length],
  );

  const addField = useCallback(() => {
    setDraft((previous) =>
      previous ? { ...previous, fields: [...previous.fields, blankField(previous.fields.length)] } : previous,
    );
  }, []);

  const removeField = useCallback((index: number) => {
    setDraft((previous) =>
      previous
        ? { ...previous, fields: previous.fields.filter((_, position) => position !== index) }
        : previous,
    );
  }, []);

  const moveField = useCallback((index: number, delta: number) => {
    setDraft((previous) => {
      if (!previous) return previous;
      const target = index + delta;
      if (target < 0 || target >= previous.fields.length) return previous;
      const fields = [...previous.fields];
      const [moved] = fields.splice(index, 1);
      if (!moved) return previous;
      fields.splice(target, 0, moved);
      return {
        ...previous,
        fields: fields.map((field, position) => ({ ...field, display_order: position })),
      };
    });
  }, []);

  const moveSection = useCallback(
    (section: FormSection, delta: number) => {
      const index = sections.findIndex((candidate) => candidate.key === section.key);
      const target = index + delta;
      if (index < 0 || target < 0 || target >= sections.length) return;
      const other = sections[target];
      if (!other) return;
      // Intercambio de orden: dos upserts.
      save.mutate({ ...section, fields: stripIds(section.fields), display_order: other.display_order });
      save.mutate({ ...other, fields: stripIds(other.fields), display_order: section.display_order });
    },
    [sections, save],
  );

  return {
    definition,
    sections,
    bindable,
    draft,
    setDraft,
    editSection,
    newSection,
    bindBlock,
    addField,
    removeField,
    moveField,
    moveSection,
    save: () => draft && save.mutate(draft),
    saving: save.isPending,
    saveError: save.error,
  };
}

function stripIds(fields: FormField[]): Array<Omit<FormField, 'id' | 'section_id'>> {
  return fields.map(({ id: _id, section_id: _sid, ...field }) => field);
}
