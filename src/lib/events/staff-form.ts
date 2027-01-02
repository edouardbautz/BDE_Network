import {
  contentOfDate,
  dateSourceOf,
  type IntraContent,
  type IntraDate,
  type SaidField,
} from './staff-content';
import type { StaffTemplate, TemplateField } from './staff-template';
import { toLocalDateTime } from './time';

// The staff of some schools receives the events through a form of its own (Airtable, Google Forms...). The platform never sends it: it
// makes the address that opens it already filled, and a person reads it, completes it and sends it (see "The staff's own form" in
// docs/architecture.md). Pure and light: the settings page builds the same address in the browser, to try what is not saved yet.

export const STAFF_FORM_PROVIDERS = ['airtable', 'google', 'other'] as const;
export type StaffFormProvider = (typeof STAFF_FORM_PROVIDERS)[number];

/** `iso` is 2027-01-31, which no form reads as another day; the others are for a form that takes the date as a text. */
export const STAFF_FORM_DATES = ['iso', 'dmy', 'mdy'] as const;
export type StaffFormDates = (typeof STAFF_FORM_DATES)[number];

export const STAFF_FORM_MAX_TEXT = 200;
export const STAFF_FORM_MAX_URL = 500;
export const STAFF_FORM_MAX_REMINDER_DAYS = 60;

/** Where the staff's own form is, and how it takes what it is filled with. Which of its fields holds what is on the fields themselves (`externalName`). */
export interface StaffForm {
  url: string;
  provider: StaffFormProvider;
  dates: StaffFormDates;
  /** What a ticked and an unticked box are called in the address; blank: the field is left out. */
  yes: string;
  no: string;
  /** An event that repeats: one sending with the list of its dates, or one for each date. */
  series: 'series' | 'date';
  /** How many days before the event a forgotten sending is recalled; 0: never. */
  reminderDays: number;
}

/** The longest address the forms take: Airtable documents 8,000 characters and answers an error above. */
export const MAX_FORM_ADDRESS = 8000;

const PARAM_PREFIX: Record<StaffFormProvider, string> = {
  airtable: 'prefill_',
  google: '',
  other: '',
};

/** What the settings start from for a kind of form. */
export const staffFormPreset = (provider: StaffFormProvider): StaffForm => ({
  url: '',
  provider,
  dates: 'iso',
  yes: provider === 'airtable' ? 'true' : 'Oui',
  no: provider === 'airtable' ? 'false' : 'Non',
  series: 'series',
  reminderDays: 7,
});

/** The kind of form an address leads to. */
export function providerOf(url: URL): StaffFormProvider {
  if (/(^|\.)airtable\.com$/.test(url.hostname)) return 'airtable';
  return ['docs.google.com', 'forms.gle'].includes(url.hostname) ? 'google' : 'other';
}

/** An address the form can have: https, a real host, no credentials. Null for anything else. */
export function parseFormAddress(value: string): URL | null {
  const text = value.trim();
  if (text === '' || text.length > STAFF_FORM_MAX_URL) return null;
  let url: URL;
  try {
    url = new URL(text);
  } catch {
    return null;
  }
  if (url.protocol !== 'https:' || url.username || url.password) return null;
  // a name with a dot that is not an address of a machine: the form is on the public web
  if (!url.hostname.includes('.') || /^[\d.]+$/.test(url.hostname)) return null;
  url.hash = '';
  return url;
}

/** Whether a parameter of an address fills a field (the others belong to the address and stay). */
const fillsField = (name: string) => name.startsWith('prefill_') || name.startsWith('entry.');

/**
 * What an address already filled says of its form: the address alone, and the fields it names with the value each holds. Google Forms names
 * its fields by numbers that only such a link shows ("Get pre-filled link"), so the settings take one and read them.
 */
export function readFilledAddress(
  value: string,
): { url: string; fields: { name: string; example: string }[] } | null {
  let url: URL;
  try {
    url = new URL(value.trim());
  } catch {
    return null;
  }
  const fields: { name: string; example: string }[] = [];
  const kept = new URLSearchParams();
  for (const [name, example] of url.searchParams) {
    if (!fillsField(name)) {
      kept.append(name, example);
      continue;
    }
    const plain = name.startsWith('prefill_') ? name.slice('prefill_'.length) : name;
    if (!fields.some((field) => field.name === plain)) fields.push({ name: plain, example });
  }
  if (fields.length === 0) return null;
  url.search = kept.toString();
  return { url: url.toString(), fields };
}

const two = (value: number) => String(value).padStart(2, '0');

function dayOf(iso: string, format: StaffFormDates, timeZone: string): string {
  const { day, month, year } = toLocalDateTime(new Date(iso), timeZone);
  if (format === 'dmy') return `${two(day)}/${two(month)}/${year}`;
  if (format === 'mdy') return `${two(month)}/${two(day)}/${year}`;
  return `${year}-${two(month)}-${two(day)}`;
}

function timeOf(iso: string, timeZone: string): string {
  const { hour, minute } = toLocalDateTime(new Date(iso), timeZone);
  return `${two(hour)}:${two(minute)}`;
}

/** The dates a sending is about: those still to come, or all of them when none is. */
function datesToTell(content: IntraContent, now: Date): IntraDate[] {
  const ahead = content.dates.filter((date) => new Date(date.end) > now);
  return ahead.length > 0 ? ahead : content.dates;
}

/** The list of the dates of an event that repeats, a line each, as it is added to the description. */
function datesList(dates: readonly IntraDate[], title: string, timeZone: string): string {
  const line = (date: IntraDate) => {
    const day = dayOf(date.start, 'dmy', timeZone);
    const endDay = dayOf(date.end, 'dmy', timeZone);
    const end = `${endDay === day ? '' : `${endDay} `}${timeOf(date.end, timeZone)}`;
    const own = [date.title, date.location].filter(Boolean).join(', ');
    return `- ${day} ${timeOf(date.start, timeZone)} - ${end}${own ? ` (${own})` : ''}`;
  };
  return [title, ...dates.map(line)].join('\n');
}

export interface FilledForm {
  /** The address that opens the form already filled. */
  url: string;
  /** The form's site, as the person is told where the information goes. */
  host: string;
  /** What did not fit, and has to be copied by hand, as the form should hold it. */
  omitted: { id: string; label: string; value: string }[];
}

/** An answer as the staff's own form writes it: several values for several choices, none to leave the field out. */
function externalValues(form: StaffForm, field: TemplateField, said: SaidField): string[] {
  const { value } = said;
  const nameOf = (id: string) => {
    const option = field.options?.find((one) => one.id === id);
    return option ? (option.externalName ?? option.label) : null;
  };
  if (field.type === 'checkbox')
    return [field.externalAlways || value === true ? form.yes : form.no];
  if (value === null) return [];
  if (field.type === 'choice') return [nameOf(String(value)) ?? ''];
  if (field.type === 'choices') {
    const names = (value as string[]).flatMap((id) => nameOf(id) ?? []);
    // Google Forms takes a box for each choice, Airtable a list
    return form.provider === 'google' ? names : [names.join(',')];
  }
  if (field.type === 'date') {
    const [year, month, day] = String(value).split('-');
    if (form.dates === 'dmy') return [`${day}/${month}/${year}`];
    return [form.dates === 'mdy' ? `${month}/${day}/${year}` : String(value)];
  }
  return [said.text ?? String(value)];
}

/** What is left out first when the address is too long: the description, the other long texts, a list of words, then the longest. */
function byWeight(a: { field: TemplateField; values: string[] }, b: typeof a): number {
  const rank = ({ source, answer, type, format }: TemplateField) => {
    if (answer === 'event' && source === 'description') return 0;
    if (type === 'longText') return 1;
    return format === 'list' ? 2 : 3;
  };
  const size = ({ values }: typeof a) => encodeURIComponent(values.join()).length;
  return rank(a.field) - rank(b.field) || size(b) - size(a);
}

/**
 * The address of the form filled with an event. `date`: one date of an event that repeats, when each has its own sending. `datesTitle`: the
 * words above the list of the dates.
 */
export function fillStaffForm(
  form: StaffForm,
  template: StaffTemplate,
  content: IntraContent,
  options: { timeZone: string; datesTitle: string; now: Date; date?: IntraDate },
): FilledForm | null {
  const base = parseFormAddress(form.url);
  if (!base) return null;
  const { timeZone, date } = options;
  const told = date ? contentOfDate(content, date) : content;
  const dates = datesToTell(told, options.now);
  const first = dates[0];
  if (!first) return null;
  const repeats = dates.length > 1;
  // one date left: what it has of its own is what the form is about
  const event = repeats ? told : contentOfDate(told, first);
  const said = new Map(event.fields.map((field) => [field.id, field]));

  const valuesOf = (field: TemplateField): string[] => {
    const answer = said.get(field.id);
    if (!answer) return [];
    switch (dateSourceOf(answer)) {
      case 'startDate':
        return [dayOf(first.start, form.dates, timeZone)];
      case 'startTime':
        return [timeOf(first.start, timeZone)];
      case 'endDate':
        return [dayOf(first.end, form.dates, timeZone)];
      case 'endTime':
        return [timeOf(first.end, timeZone)];
    }
    const values = externalValues(form, field, answer);
    if (!repeats || answer.from !== 'description') return values;
    return [
      [...values, datesList(dates, options.datesTitle, timeZone)].filter(Boolean).join('\n\n'),
    ];
  };
  const filled = template.fields.flatMap((field) => {
    const name = field.externalName;
    const values = name ? valuesOf(field).filter((value) => value !== '') : [];
    return name && values.length > 0 ? [{ field, name, values }] : [];
  });

  const address = (left: ReadonlySet<string>) => {
    const params = filled
      .filter(({ field }) => !left.has(field.id))
      .flatMap(({ name, values }) =>
        values.map(
          (value) =>
            `${encodeURIComponent(PARAM_PREFIX[form.provider] + name)}=${encodeURIComponent(value)}`,
        ),
      );
    const own = base.search.replace(/^\?/, '');
    return `${base.origin}${base.pathname}?${[own, ...params].filter(Boolean).join('&')}`;
  };

  const omitted: FilledForm['omitted'] = [];
  let url = address(new Set());
  for (const { field, values } of [...filled].sort(byWeight)) {
    if (url.length <= MAX_FORM_ADDRESS) break;
    omitted.push({ id: field.id, label: field.label, value: values.join(', ') });
    url = address(new Set(omitted.map(({ id }) => id)));
  }
  return { url, host: base.hostname.replace(/^www\./, ''), omitted };
}

/** What is wrong with a form as it was typed, as a code the settings page words; null when it can be used. */
export type StaffFormProblem =
  'staffFormAddress' | 'staffFormNoField' | 'staffFormChoice' | 'staffFormInvalid';

export function checkStaffForm(form: StaffForm, template: StaffTemplate): StaffFormProblem | null {
  if (!parseFormAddress(form.url)) return 'staffFormAddress';
  const named = template.fields.filter((field) => field.externalName);
  if (named.length === 0) return 'staffFormNoField';
  // a box that is always ticked needs the word that ticks it
  if (named.some(({ type }) => type === 'checkbox') && !form.yes) return 'staffFormChoice';
  const { reminderDays } = form;
  if (
    !Number.isInteger(reminderDays) ||
    reminderDays < 0 ||
    reminderDays > STAFF_FORM_MAX_REMINDER_DAYS
  ) {
    return 'staffFormInvalid';
  }
  return null;
}
