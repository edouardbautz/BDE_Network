import type { StaffTemplate, TemplateField } from './staff-template';
import { defaultTemplate } from './staff-template-default';

// The form of the staff as version 1.7 wrote it in the settings: which of its fields held which of the fourteen things the platform knew.
// Each of them is a field of the BDE's own form now, which carries its name over there. A configuration file of that version, a settings row it
// wrote and a copy put back are all read this way; what is saved next is written the new way.

const FIELD_OF: Record<string, string> = {
  organizerLogin: 'organizer',
  title: 'title',
  audience: 'audience',
  startDate: 'start-date',
  startTime: 'start-time',
  endDate: 'end-date',
  endTime: 'end-time',
  description: 'description',
  location: 'location',
  maxPeople: 'max-people',
  waitingList: 'waiting-list',
  kind: 'kind',
  unsubscribeHours: 'unsubscribe-hours',
  keywords: 'keywords',
};

type Json = Record<string, unknown>;
const isRecord = (value: unknown): value is Json =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const textOf = (value: unknown) => (typeof value === 'string' ? value.trim() : '');

function templateOf(old: Json & { fields: unknown[] }, locale: string): StaffTemplate {
  const names = new Map<string, string[]>();
  for (const entry of old.fields) {
    if (!isRecord(entry)) continue;
    const id = FIELD_OF[String(entry.info)];
    const name = textOf(entry.name);
    if (id && name) names.set(id, [...(names.get(id) ?? []), name]);
  }
  const audiences = isRecord(old.audiences) ? old.audiences : {};
  const kinds = isRecord(old.kinds) ? old.kinds : {};
  const choiceName = (id: string, label: string) =>
    textOf(audiences[id.toUpperCase()]) || textOf(kinds[label]);

  return {
    fields: defaultTemplate(locale).fields.flatMap((field): TemplateField[] => {
      const [name, ...others] = names.get(field.id) ?? [];
      const converted: TemplateField = {
        ...field,
        ...(name && { externalName: name }),
        ...(field.options && {
          options: field.options.map((option) => {
            const externalName = choiceName(option.id, option.label);
            return externalName && externalName !== option.label
              ? { ...option, externalName }
              : option;
          }),
        }),
        ...(field.id === 'waiting-list' &&
          old.waitingList === 'always' && { externalAlways: true as const }),
      };
      // two fields over there for one thing: the second one is a field of its own, when the event answers it
      const copies = field.answer === 'event' ? others : [];
      return [
        converted,
        ...copies.map((externalName, index) => ({
          ...field,
          id: `${field.id}-${index + 2}`,
          label: externalName,
          externalName,
        })),
      ];
    }),
  };
}

/** A configuration with the form of the staff as 1.7 wrote it, in today's shape; any other one as it is. */
export function upgradeStaffForm(config: unknown): unknown {
  if (!isRecord(config) || !isRecord(config.events)) return config;
  const { events } = config;
  const old = events.staffForm;
  if (!isRecord(old) || !Array.isArray(old.fields)) return config;
  const locale = isRecord(config.bde) ? textOf(config.bde.defaultLocale) : '';
  const kept = { ...old };
  for (const key of ['fields', 'audiences', 'kinds', 'waitingList']) delete kept[key];
  return {
    ...config,
    events: {
      ...events,
      staffForm: kept,
      form: events.form ?? templateOf({ ...old, fields: old.fields }, locale),
    },
  };
}
