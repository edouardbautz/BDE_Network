import {
  newId,
  typeKeepsAnswers,
  type FieldOption,
  type FieldType,
  type StaffTemplate,
  type TemplateField,
} from '@/lib/events/staff-template';

// What the page of the staff's form holds while it is changed: the fields, each with what it was when it was saved. Pure.

export interface OptionRow {
  /** A local identifier, for React. */
  key: string;
  /** Blank until the choice is saved for the first time: then its identifier never changes. */
  id: string;
  label: string;
  externalName: string;
}

export interface Row {
  key: string;
  field: TemplateField;
  options: OptionRow[];
  /** Somebody has to look at it: the import guessed it. */
  unsure?: boolean;
}

let next = 0;
export const localKey = (): string => `row-${(next += 1)}`;

export const optionRow = (option: FieldOption): OptionRow => ({
  key: localKey(),
  id: option.id,
  label: option.label,
  externalName: option.externalName ?? '',
});

export const rowOf = (field: TemplateField, unsure = false): Row => ({
  key: localKey(),
  field,
  options: (field.options ?? []).map(optionRow),
  unsure,
});

export const isChoice = (type: FieldType): boolean => type === 'choice' || type === 'choices';

const named = (externalName: string | undefined) => externalName?.replace(/\s+/g, ' ').trim();

/**
 * The form as it would be saved. A field keeps its identifier, and the answers that go with it, as long as its type can keep them; otherwise
 * it is another field. An empty help, name or line of choices is none.
 */
export function templateOf(rows: readonly Row[], saved: StaffTemplate): StaffTemplate {
  const types = new Map(saved.fields.map(({ id, type }) => [id, type]));
  const taken = new Set(types.keys());
  const fields = rows.map(({ field, options }): TemplateField => {
    const was = types.get(field.id);
    const label = field.label.replace(/\s+/g, ' ').trim();
    const keeps = field.id !== '' && (was === undefined || typeKeepsAnswers(was, field.type));
    const id = keeps ? field.id : newId(label, taken);
    taken.add(id);

    const optionIds = new Set(options.map((option) => option.id));
    const choices = options.flatMap((option): FieldOption[] => {
      const text = option.label.replace(/\s+/g, ' ').trim();
      if (text === '') return [];
      const optionId = option.id || newId(text, optionIds);
      optionIds.add(optionId);
      const externalName = named(option.externalName);
      return [
        {
          id: optionId,
          label: text,
          ...(externalName && { externalName }),
        },
      ];
    });
    const { help, externalName, format, min, max, ...rest } = field;
    delete rest.options;
    const name = named(externalName);
    return {
      ...rest,
      id,
      label,
      ...(help?.trim() && { help: help.trim() }),
      ...(isChoice(field.type) && { options: choices }),
      ...(field.type === 'shortText' && format && { format }),
      ...(field.type === 'number' && min !== undefined && { min }),
      ...(field.type === 'number' && max !== undefined && { max }),
      ...(name && { externalName: name }),
    };
  });
  return { fields };
}

/** JSON whose keys are in order: two forms that say the same are the same text. */
const written = (value: unknown): string =>
  JSON.stringify(value, (_key, inner: unknown) =>
    inner && typeof inner === 'object' && !Array.isArray(inner)
      ? Object.fromEntries(Object.entries(inner).sort(([a], [b]) => (a < b ? -1 : 1)))
      : inner,
  );

/** How many fields differ from what is saved: added, taken out, changed, or moved (which counts once). */
export function countChanges(saved: StaffTemplate, now: StaffTemplate): number {
  const before = new Map(saved.fields.map((field) => [field.id, field]));
  const after = new Set(now.fields.map(({ id }) => id));
  const changed = now.fields.filter((field) => {
    const was = before.get(field.id);
    return !was || written(was) !== written(field);
  }).length;
  const removed = saved.fields.filter(({ id }) => !after.has(id)).length;
  const order = (template: StaffTemplate, other: ReadonlySet<string>) =>
    template.fields.flatMap(({ id }) => (other.has(id) ? [id] : [])).join();
  const moved = order(saved, after) !== order(now, new Set(before.keys())) ? 1 : 0;
  return changed + removed + moved;
}
