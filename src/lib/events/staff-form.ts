import type { IntraAudience } from '@/generated/prisma/client';
import { INTRA_AUDIENCES, INTRA_KINDS } from './intra';
import type { IntraContent, IntraDate } from './intra-request';
import { toLocalDateTime } from './time';

// The staff of some schools receives the events through a form of its own (Airtable, Google Forms...). The platform never sends it: it
// makes the address that opens it already filled, and a person reads it, completes it and sends it (see "The staff's own form" in
// docs/architecture.md). Pure and light: the settings page builds the same address in the browser, to try what is not saved yet.

/** What the platform can write in a field of the form, in the order the settings list it. */
export const STAFF_FORM_INFOS = [
  'organizerLogin',
  'title',
  'audience',
  'startDate',
  'startTime',
  'endDate',
  'endTime',
  'description',
  'location',
  'maxPeople',
  'waitingList',
  'kind',
  'unsubscribeHours',
  'keywords',
] as const;
export type StaffFormInfo = (typeof STAFF_FORM_INFOS)[number];

export const STAFF_FORM_PROVIDERS = ['airtable', 'google', 'other'] as const;
export type StaffFormProvider = (typeof STAFF_FORM_PROVIDERS)[number];

/** `iso` is 2027-01-31, which no form reads as another day; the others are for a form that takes the date as a text. */
export const STAFF_FORM_DATES = ['iso', 'dmy', 'mdy'] as const;
export type StaffFormDates = (typeof STAFF_FORM_DATES)[number];

export const STAFF_FORM_MAX_FIELDS = 40;
export const STAFF_FORM_MAX_TEXT = 200;
export const STAFF_FORM_MAX_URL = 500;
export const STAFF_FORM_MAX_REMINDER_DAYS = 60;

export interface StaffFormField {
  info: StaffFormInfo;
  /** The name of the field in the form, as it is written there (`entry.123` for Google Forms). */
  name: string;
}

export interface StaffForm {
  url: string;
  provider: StaffFormProvider;
  fields: StaffFormField[];
  dates: StaffFormDates;
  /** The choices of the form, written exactly as the form writes them: a form drops a choice it does not know, and says nothing. */
  audiences: Record<IntraAudience, string>;
  kinds: Record<string, string>;
  /** What a ticked and an unticked box are called in the address; blank: the field is left out. */
  yes: string;
  no: string;
  /** `always`: the waiting list is ticked whatever the event says (a form that requires the box). */
  waitingList: 'event' | 'always';
  /** An event that repeats: one sending with the list of its dates, or one for each date. */
  series: 'series' | 'date';
  /** How many days before the event a forgotten sending is recalled; 0: never. */
  reminderDays: number;
}

/** The longest address the forms take: Airtable documents 8,000 characters and answers an error above. */
export const MAX_FORM_ADDRESS = 8000;

/** What is left out first when the address is too long: the person copies it into the form by hand. */
const DROPPABLE = ['description', 'keywords'] as const satisfies readonly StaffFormInfo[];

const PARAM_PREFIX: Record<StaffFormProvider, string> = {
  airtable: 'prefill_',
  google: '',
  other: '',
};

/** The names of the fields of the form of the intra, as the staff of 42 Nice wrote them in Airtable: a start that is corrected by hand. */
const AIRTABLE_NAMES: Record<StaffFormInfo, string> = {
  organizerLogin: "Login de l'organisateur",
  title: "Nom de l'event",
  audience: 'Disponible pour ?',
  startDate: 'Date de début',
  startTime: 'Heure de début',
  endDate: 'Date de fin',
  endTime: 'Heure de fin',
  description: "Description de l'event",
  location: 'Localisation',
  maxPeople: 'Nombre max de personnes',
  waitingList: 'Waitlist',
  kind: 'Genre',
  unsubscribeHours: 'Temps avant de ne plus pouvoir se désinscrire',
  keywords: 'Mots clés',
};

/** What the settings start from for a kind of form. */
export function staffFormPreset(provider: StaffFormProvider): StaffForm {
  return {
    url: '',
    provider,
    fields: STAFF_FORM_INFOS.map((info) => ({
      info,
      name: provider === 'airtable' ? AIRTABLE_NAMES[info] : '',
    })),
    dates: 'iso',
    audiences: { STUDENTS: 'Etudiants', PISCINERS: 'Piscineux', BOTH: 'Les deux' },
    kinds: Object.fromEntries(
      INTRA_KINDS.map((kind) => [
        kind,
        // the form of Airtable writes the kinds with spaces around the slash
        provider === 'airtable' ? kind.replace('/', ' / ') : kind,
      ]),
    ),
    yes: provider === 'airtable' ? 'true' : 'Oui',
    no: provider === 'airtable' ? 'false' : 'Non',
    waitingList: 'event',
    series: 'series',
    reminderDays: 7,
  };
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

/** The content of one date alone, as an event that does not repeat: what the date has of its own in the place of the series'. */
export function contentOfDate(content: IntraContent, date: IntraDate): IntraContent {
  const shared = date.sentAs ?? content;
  return {
    title: date.title ?? shared.title,
    description: date.description ?? shared.description,
    location: date.location ?? shared.location,
    fields: shared.fields,
    dates: [{ start: date.start, end: date.end }],
  };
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
  /** What did not fit, and has to be copied by hand. */
  omitted: StaffFormInfo[];
  /** The description as the form should hold it (with the dates of an event that repeats), for the copy. */
  description: string;
}

/**
 * The address of the form filled with an event. `date`: one date of an event that repeats, when each has its own sending. `datesTitle`: the
 * words above the list of the dates.
 */
export function fillStaffForm(
  form: StaffForm,
  content: IntraContent,
  options: { timeZone: string; datesTitle: string; now: Date; date?: IntraDate },
): FilledForm | null {
  const base = parseFormAddress(form.url);
  if (!base) return null;
  const { timeZone, date } = options;
  const event = date ? contentOfDate(content, date) : content;
  const dates = datesToTell(event, options.now);
  const first = dates[0];
  if (!first) return null;
  const { fields } = event;
  const description =
    dates.length > 1
      ? [event.description, datesList(dates, options.datesTitle, timeZone)]
          .filter(Boolean)
          .join('\n\n')
      : (first.description ?? event.description);
  const waiting = form.waitingList === 'always' || fields.waitingList;

  const values: Record<StaffFormInfo, string> = {
    organizerLogin: fields.organizerLogin,
    title: dates.length > 1 ? event.title : (first.title ?? event.title),
    audience: form.audiences[fields.audience],
    startDate: dayOf(first.start, form.dates, timeZone),
    startTime: timeOf(first.start, timeZone),
    endDate: dayOf(first.end, form.dates, timeZone),
    endTime: timeOf(first.end, timeZone),
    description,
    location: dates.length > 1 ? event.location : (first.location ?? event.location),
    maxPeople: String(fields.maxPeople),
    waitingList: waiting ? form.yes : form.no,
    kind: form.kinds[fields.kind] ?? fields.kind,
    unsubscribeHours: String(fields.unsubscribeHours),
    keywords: fields.keywords.join(', '),
  };

  const address = (left: readonly StaffFormInfo[]) => {
    const params = form.fields
      .filter(({ info, name }) => name.trim() !== '' && !left.includes(info) && values[info] !== '')
      .map(
        ({ info, name }) =>
          `${encodeURIComponent(PARAM_PREFIX[form.provider] + name.trim())}=${encodeURIComponent(values[info])}`,
      );
    const own = base.search.replace(/^\?/, '');
    return `${base.origin}${base.pathname}?${[own, ...params].filter(Boolean).join('&')}`;
  };

  const omitted: StaffFormInfo[] = [];
  let url = address(omitted);
  for (const info of DROPPABLE) {
    if (url.length <= MAX_FORM_ADDRESS) break;
    if (!form.fields.some((field) => field.info === info)) continue;
    omitted.push(info);
    url = address(omitted);
  }
  return { url, host: base.hostname.replace(/^www\./, ''), omitted, description };
}

/** What is wrong with a form as it was typed, as a code the settings page words; null when it can be used. */
export type StaffFormProblem =
  | 'staffFormAddress'
  | 'staffFormNoField'
  | 'staffFormFieldTwice'
  | 'staffFormChoice'
  | 'staffFormInvalid';

export function checkStaffForm(form: StaffForm): StaffFormProblem | null {
  if (!parseFormAddress(form.url)) return 'staffFormAddress';
  const named = form.fields.filter((field) => field.name !== '');
  if (named.length === 0) return 'staffFormNoField';
  if (named.length > STAFF_FORM_MAX_FIELDS) return 'staffFormInvalid';
  if (new Set(named.map((field) => field.name)).size !== named.length) return 'staffFormFieldTwice';
  const uses = (info: StaffFormInfo) => named.some((field) => field.info === info);
  if (uses('audience') && INTRA_AUDIENCES.some((audience) => !form.audiences[audience])) {
    return 'staffFormChoice';
  }
  if (uses('kind') && INTRA_KINDS.some((kind) => !form.kinds[kind])) return 'staffFormChoice';
  // a box that is always ticked needs the word that ticks it
  if (uses('waitingList') && !form.yes) return 'staffFormChoice';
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

/** The invented event the settings try the form with. */
export function exampleContent(now: Date, login: string): IntraContent {
  const start = new Date(now.getTime() + 21 * 86_400_000);
  start.setUTCHours(17, 30, 0, 0);
  return {
    title: 'Test de la plateforme du BDE',
    description:
      "Ceci est un essai : n'envoyez pas ce formulaire.\n\n**Gras**, « accents » & symboles.",
    location: 'Salle B (2e étage)',
    fields: {
      organizerLogin: login,
      audience: 'BOTH',
      maxPeople: 42,
      waitingList: true,
      kind: 'Meet/event',
      unsubscribeHours: 24,
      keywords: ['essai', 'bde'],
    },
    dates: [
      { start: start.toISOString(), end: new Date(start.getTime() + 2 * 3_600_000).toISOString() },
    ],
  };
}
