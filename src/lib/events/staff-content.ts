import type { EventRecord } from './series';
import {
  readAnswers,
  type Answer,
  type FieldSource,
  type FieldType,
  type StaffTemplate,
  type TemplateField,
} from './staff-template';

// What an event says to the school's staff, field by field of the form its BDE wrote: what the staff copies, what its own form is filled with,
// what the messages show, and what is kept of a sending. Pure and light: the settings page uses it in the browser.

/** One date of the event as the intra needs it. A value the date has of its own is there only when it differs from the
 * series': most dates are just a start and an end. */
export interface IntraDate {
  /** ISO 8601, UTC. */
  start: string;
  end: string;
  title?: string;
  description?: string;
  location?: string;
  /** Only in what was sent by the staff's own form, a date at a time: the event as it was then, when it changed since (`staff-form-state.ts`). */
  sentAs?: Omit<IntraContent, 'dates'>;
}

/**
 * One field of the staff's form with what the event says for it, and everything it takes to read it later: the form may have changed since,
 * and what the staff received stays as it received it.
 */
export interface SaidField {
  id: string;
  label: string;
  type: FieldType;
  /** Null: nobody answered, or the field is a date (`dates` holds them). */
  value: Answer | null;
  /** The answer in words, when it is not the value itself (a choice, a day). A box has none: it is worded by whoever shows it. */
  text?: string;
  /** Nobody types it: it comes from the event, or it is always the same. */
  from?: FieldSource | 'fixed';
  /** A field that was made required after the event was written: nobody was asked yet. */
  open?: true;
}

/** Everything the staff copies for an event, and so everything whose change is worth telling them. */
export interface IntraContent {
  title: string;
  /** In the order of the staff's form. */
  fields: SaidField[];
  /** The dates that are published (confirmed and not cancelled), in order. At least one. */
  dates: IntraDate[];
}

/** An event row with what the content is made of. */
export type IntraSource = EventRecord & { formAnswers?: unknown };

/** What of an event answers the form. */
export type SaidEvent = Pick<
  IntraSource,
  'title' | 'description' | 'location' | 'categoryKey' | 'authorLogin' | 'formAnswers'
> & { assignees: readonly { login: string }[] };

/** What the content is made with: the settings of the moment (`staffContext`). */
export interface StaffContext {
  template: StaffTemplate;
  timeZone: string;
  categoryLabel: (key: string) => string;
}

/** The texts a date can have of its own. */
export const OWN_TEXTS = ['title', 'description', 'location'] as const;
export type OwnText = (typeof OWN_TEXTS)[number];

/** An answer in words, or undefined when it is written as it is. */
function wordsOf(field: TemplateField, value: Answer): string | undefined {
  const label = (id: string) => field.options?.find((option) => option.id === id)?.label ?? id;
  if (field.type === 'choice') return label(String(value));
  if (field.type === 'choices') return (value as string[]).map(label).join(', ');
  if (field.type === 'date') return String(value).split('-').reverse().join('/');
  return undefined;
}

/** What an event says for every field of the form. */
export function saidFields(
  event: SaidEvent,
  { template, categoryLabel }: Omit<StaffContext, 'timeZone'>,
): SaidField[] {
  const answers = readAnswers(template, event.formAnswers);
  const fromEvent = (source: FieldSource): Pick<SaidField, 'value' | 'text'> => {
    switch (source) {
      case 'title':
        return { value: event.title };
      case 'description':
        return { value: event.description ?? '' };
      case 'location':
        return { value: event.location ?? '' };
      case 'category':
        return { value: event.categoryKey, text: categoryLabel(event.categoryKey) };
      case 'assignees':
        return { value: event.assignees.map(({ login }) => login).join(', ') };
      case 'authorLogin':
        return { value: event.authorLogin ?? '' };
      default:
        return { value: null };
    }
  };
  return template.fields.map((field): SaidField => {
    const { id, label, type, required, answer, source } = field;
    if (answer === 'event' && source) {
      return { id, label, type, ...fromEvent(source), from: source };
    }
    const value = (answer === 'fixed' ? field.value : answers[id]) ?? null;
    const text = value === null ? undefined : wordsOf(field, value);
    return {
      id,
      label,
      type,
      value,
      ...(text !== undefined && { text }),
      ...(answer === 'fixed' && { from: 'fixed' as const }),
      ...(value === null && required && { open: true as const }),
    };
  });
}

/** A text of the event, as the form has it; undefined when the form does not ask for it. */
export function saidText(content: Pick<IntraContent, 'fields'>, source: FieldSource) {
  const value = content.fields.find(({ from }) => from === source)?.value;
  return typeof value === 'string' ? value : undefined;
}

/** The four sources that belong to a date: an event that repeats has them once for each. */
export const DATE_SOURCES = [
  'startDate',
  'startTime',
  'endDate',
  'endTime',
] as const satisfies readonly FieldSource[];
export type DateSource = (typeof DATE_SOURCES)[number];

export const dateSourceOf = ({ from }: SaidField): DateSource | null =>
  DATE_SOURCES.find((source) => source === from) ?? null;

/** How a box is worded, in the language of whoever reads. */
export interface BoxWords {
  yes: string;
  no: string;
}

/** The answer to a field that is not a date, as plain text to copy. */
export function fieldText({ value, text }: SaidField, words: BoxWords): string {
  if (value === null) return '';
  if (typeof value === 'boolean') return value ? words.yes : words.no;
  return text ?? (Array.isArray(value) ? value.join(', ') : String(value));
}

/** The content of one date alone, as an event that does not repeat: what the date has of its own in the place of the series'. */
export function contentOfDate(content: IntraContent, date: IntraDate): IntraContent {
  const shared = date.sentAs ?? content;
  return {
    title: date.title ?? shared.title,
    fields: shared.fields.map((field) => {
      const key = OWN_TEXTS.find((own) => own === field.from);
      const own = key && date[key];
      return own === undefined ? field : { ...field, value: own };
    }),
    dates: [{ start: date.start, end: date.end }],
  };
}
