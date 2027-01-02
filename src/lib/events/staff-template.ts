// What the school's staff asks for each event, as its own BDE wrote it (docs/architecture.md, "The form of the staff"): the fields, and the
// answers an event gives to them. Pure, like `input.ts`: the browser shows the errors, the server checks again.
//
// An answer belongs to the `id` of a field, and a choice to the `id` of an option: both never change, so that renaming, reordering or taking
// a field out never touches what the events hold.

export const FIELD_TYPES = [
  'shortText',
  'longText',
  'number',
  'date',
  'time',
  'checkbox',
  'choice',
  'choices',
] as const;
export type FieldType = (typeof FIELD_TYPES)[number];

/** What of the event can answer a field, or start its answer. */
export const FIELD_SOURCES = [
  'title',
  'description',
  'location',
  'startDate',
  'startTime',
  'endDate',
  'endTime',
  'category',
  'assignees',
  'authorLogin',
  'lastAnswer',
] as const;
export type FieldSource = (typeof FIELD_SOURCES)[number];

/** `event`: taken from the event, never asked. `prefilled`: asked, and started from the source. `asked`. `fixed`: always the same. */
export const ANSWER_MODES = ['event', 'prefilled', 'asked', 'fixed'] as const;
export type AnswerMode = (typeof ANSWER_MODES)[number];

/** An option is its id, several are a list of ids; a date is `2027-01-31` and a time `18:30`. */
export type Answer = string | number | boolean | string[];
export type Answers = Record<string, Answer>;

export interface FieldOption {
  id: string;
  label: string;
  /** What the staff's own form calls this choice, when it is not the label. */
  externalName?: string;
}

export interface TemplateField {
  id: string;
  label: string;
  type: FieldType;
  required: boolean;
  help?: string;
  options?: FieldOption[];
  /** `login`: the login of a person, which the export of one's own data looks for. `list`: words separated by commas. */
  format?: 'login' | 'list';
  min?: number;
  max?: number;
  answer: AnswerMode;
  source?: FieldSource;
  /** What a `fixed` field always answers. */
  value?: Answer;
  /** The name of the field in the staff's own form (`entry.123` for Google Forms); without one it is not filled there. */
  externalName?: string;
  /** A box the staff's own form wants ticked whatever the event says. */
  externalAlways?: boolean;
}

export interface StaffTemplate {
  fields: TemplateField[];
}

export const TEMPLATE_LIMITS = {
  fields: 40,
  options: 100,
  label: 200,
  help: 500,
  shortText: 1000,
  longText: 5000,
  /** A field of the format `list`: how many words, and how long each. */
  listWords: 20,
  listWord: 40,
  /** The answers of one event, as JSON. */
  answers: 65_536,
} as const;

const ID = /^[a-z0-9][a-z0-9-]{0,39}$/;
/** Names every object has: an answer kept under one of them would not be an answer. */
const RESERVED = new Set(['constructor', 'prototype']);

export const isFieldId = (value: unknown): value is string =>
  typeof value === 'string' && ID.test(value) && !RESERVED.has(value);

/** An id made from a label, that none of `taken` has. */
export function newId(label: string, taken: ReadonlySet<string>): string {
  const base =
    label
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 32)
      .replace(/-+$/, '') || 'field';
  const start = isFieldId(base) ? base : `${base}-field`;
  let id = start;
  for (let n = 2; taken.has(id); n += 1) id = `${start}-${n}`;
  return id;
}

/** Control characters, and the ones that turn the direction of a text around: a label or an answer never needs them. */
const HIDDEN = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/g;
export const cleanText = (value: string): string =>
  value.replace(/\r\n?/g, '\n').replace(HIDDEN, '');
export const cleanLine = (value: string): string => cleanText(value).replace(/\s+/g, ' ').trim();

// ---- the form itself -----------------------------------------------------------------------------------------------------------

export type TemplateProblem =
  | 'noField'
  | 'tooManyFields'
  | 'fieldId'
  | 'fieldTwice'
  | 'label'
  | 'help'
  | 'options'
  | 'optionTwice'
  | 'bounds'
  | 'format'
  | 'source'
  | 'fixedValue'
  | 'external'
  | 'externalTwice';

const isChoice = (type: FieldType) => type === 'choice' || type === 'choices';

/** The types a source can answer. */
const SOURCE_TYPES: Record<FieldSource, readonly FieldType[]> = {
  title: ['shortText', 'longText'],
  description: ['longText', 'shortText'],
  location: ['shortText', 'longText'],
  startDate: ['date', 'shortText'],
  startTime: ['time', 'shortText'],
  endDate: ['date', 'shortText'],
  endTime: ['time', 'shortText'],
  category: ['shortText', 'longText'],
  assignees: ['shortText', 'longText'],
  authorLogin: ['shortText'],
  lastAnswer: FIELD_TYPES,
};

/** Whether a source can answer a field of this type, in this way. */
export function sourceFits(source: FieldSource, type: FieldType, answer: AnswerMode): boolean {
  if (source === 'lastAnswer' && answer === 'event') return false;
  return SOURCE_TYPES[source].includes(type);
}

function problemOf(field: TemplateField): TemplateProblem | null {
  if (!isFieldId(field.id)) return 'fieldId';
  if (cleanLine(field.label) !== field.label || field.label === '') return 'label';
  if (field.label.length > TEMPLATE_LIMITS.label) return 'label';
  const help = field.help ?? '';
  if (help.length > TEMPLATE_LIMITS.help || cleanText(help) !== help) return 'help';

  const options = field.options ?? [];
  if (isChoice(field.type) !== options.length > 0) return 'options';
  if (options.length > TEMPLATE_LIMITS.options) return 'options';
  for (const { id, label } of options) {
    if (!isFieldId(id) || label === '' || label.length > TEMPLATE_LIMITS.label) return 'options';
    if (cleanLine(label) !== label) return 'options';
  }
  if (new Set(options.map(({ id }) => id)).size !== options.length) return 'optionTwice';
  if (new Set(options.map(({ label }) => label)).size !== options.length) return 'optionTwice';

  const bounds = [field.min, field.max].filter((bound) => bound !== undefined);
  if (bounds.length > 0 && field.type !== 'number') return 'bounds';
  if (!bounds.every(Number.isSafeInteger)) return 'bounds';
  if (field.min !== undefined && field.max !== undefined && field.min > field.max) return 'bounds';
  if (field.format && field.type !== 'shortText') return 'format';

  const needsSource = field.answer === 'event' || field.answer === 'prefilled';
  if (needsSource !== (field.source !== undefined)) return 'source';
  if (field.source && !sourceFits(field.source, field.type, field.answer)) return 'source';
  if ((field.answer === 'fixed') !== (field.value !== undefined)) return 'fixedValue';
  if (field.value !== undefined && readAnswer(field, field.value) === undefined)
    return 'fixedValue';
  const names = [field.externalName, ...options.map(({ externalName }) => externalName)];
  if (names.some((name) => name !== undefined && (cleanLine(name) !== name || name === '')))
    return 'external';
  if (names.some((name) => name && name.length > TEMPLATE_LIMITS.label)) return 'external';
  if (field.externalAlways && field.type !== 'checkbox') return 'external';
  return null;
}

/** What is wrong with a form, and the field it is about; null when it can be used. */
export function checkTemplate(
  template: StaffTemplate,
): { problem: TemplateProblem; field: string | null } | null {
  const { fields } = template;
  if (fields.length === 0) return { problem: 'noField', field: null };
  if (fields.length > TEMPLATE_LIMITS.fields) return { problem: 'tooManyFields', field: null };
  const ids = new Set<string>();
  const names = new Set<string>();
  for (const field of fields) {
    const problem = problemOf(field);
    if (problem) return { problem, field: field.id };
    if (ids.has(field.id)) return { problem: 'fieldTwice', field: field.id };
    ids.add(field.id);
    const name = field.externalName;
    if (name === undefined) continue;
    if (names.has(name)) return { problem: 'externalTwice', field: field.id };
    names.add(name);
  }
  return null;
}

// ---- the answers ---------------------------------------------------------------------------------------------------------------

export const LOGIN_MAX_LENGTH = 30;
export const LOGIN_PATTERN = /^[a-z0-9_-]{1,30}$/;
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

/** A day that exists: the 30th of February is read back as another one. */
function isDay(value: string): boolean {
  const parts = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!parts) return false;
  const [year, month, day] = parts.slice(1).map(Number) as [number, number, number];
  const read = new Date(Date.UTC(year, month - 1, day));
  return year >= 1900 && read.getUTCMonth() === month - 1 && read.getUTCDate() === day;
}

/** A stored answer, if it is one this field can have; undefined otherwise (it is JSON: never trusted). */
export function readAnswer(field: TemplateField, value: unknown): Answer | undefined {
  const known = (id: unknown) => field.options?.some((option) => option.id === id) ?? false;
  switch (field.type) {
    case 'shortText':
    case 'longText': {
      if (typeof value !== 'string' || value === '') return undefined;
      if (value.length > TEMPLATE_LIMITS[field.type]) return undefined;
      return field.format === 'login' && !LOGIN_PATTERN.test(value) ? undefined : value;
    }
    case 'number':
      if (typeof value !== 'number' || !Number.isSafeInteger(value)) return undefined;
      return value < (field.min ?? -Infinity) || value > (field.max ?? Infinity)
        ? undefined
        : value;
    case 'date':
      return typeof value === 'string' && isDay(value) ? value : undefined;
    case 'time':
      return typeof value === 'string' && TIME.test(value) ? value : undefined;
    case 'checkbox':
      return typeof value === 'boolean' ? value : undefined;
    case 'choice':
      return typeof value === 'string' && known(value) ? value : undefined;
    case 'choices':
      // a field that took one choice and now takes several keeps what was answered
      if (typeof value === 'string') return known(value) ? [value] : undefined;
      if (!Array.isArray(value) || value.length === 0 || !value.every(known)) return undefined;
      return new Set(value).size === value.length ? (value as string[]) : undefined;
  }
}

/** The fields an event answers by itself: the others are taken from it, or always the same. */
export const askedFields = (template: StaffTemplate): TemplateField[] =>
  template.fields.filter(({ answer }) => answer === 'asked' || answer === 'prefilled');

/**
 * The answers an event holds, as this form reads them: what belongs to a field that was taken out, or to another type, is left out of the
 * result (and stays in the database).
 */
export function readAnswers(template: StaffTemplate, stored: unknown): Answers {
  const answers: Answers = {};
  if (typeof stored !== 'object' || stored === null || Array.isArray(stored)) return answers;
  for (const field of askedFields(template)) {
    if (!Object.hasOwn(stored, field.id)) continue;
    const answer = readAnswer(field, (stored as Record<string, unknown>)[field.id]);
    if (answer !== undefined) answers[field.id] = answer;
  }
  return answers;
}

/** The required fields without an answer. */
export const missingAnswers = (template: StaffTemplate, answers: Answers): TemplateField[] =>
  askedFields(template).filter(({ id, required }) => required && !Object.hasOwn(answers, id));

export type AnswerError = 'required' | 'invalid' | 'tooLong' | 'tooMany' | 'tooSmall' | 'tooBig';
export type AnswerErrors = Record<string, AnswerError>;

/** What the page sends for the answers: a list of texts for each field (an optional box that is not ticked sends none). */
export type RawAnswers = Record<string, readonly string[]>;

/** A word of a list: one line, no comma. */
export const cleanWord = (value: string): string => cleanLine(value.replace(/,/g, ' '));

/** The words of a list as they are kept: no empty one, and the same word once, whatever its case. */
export function cleanWords(values: readonly string[]): string[] {
  const words = new Map<string, string>();
  for (const word of values.map(cleanWord)) {
    const key = word.toLocaleLowerCase();
    if (word !== '' && !words.has(key)) words.set(key, word);
  }
  return [...words.values()];
}

const wordsOf = (text: string): string[] => text.split(/[,\n]/);

function parseList(raw: readonly string[]): string | null | AnswerProblem {
  const words = cleanWords(raw.flatMap(wordsOf));
  if (words.length === 0) return null;
  if (words.length > TEMPLATE_LIMITS.listWords) return problem('tooMany');
  if (words.some((word) => word.length > TEMPLATE_LIMITS.listWord)) return problem('tooLong');
  return words.join(', ');
}

function parseAnswer(field: TemplateField, raw: readonly string[]): Answer | null | AnswerProblem {
  if (field.type === 'checkbox') {
    const said = raw[0] ?? '';
    // an optional box is ticked or not; a required one is a yes or a no that somebody gives
    if (said === '') return field.required ? null : false;
    return said === 'yes' || said === 'no' ? said === 'yes' : problem('invalid');
  }
  if (field.type === 'choices') {
    const chosen = raw.filter((value) => value !== '');
    if (chosen.length === 0) return null;
    return readAnswer(field, chosen) ?? problem('invalid');
  }
  if (field.format === 'list') return parseList(raw);
  const text = field.type === 'longText' ? cleanText(raw[0] ?? '').trim() : cleanLine(raw[0] ?? '');
  if (text === '') return null;
  if (field.type === 'shortText' || field.type === 'longText') {
    if (text.length > TEMPLATE_LIMITS[field.type]) return problem('tooLong');
    const value = field.format === 'login' ? text.toLowerCase() : text;
    return readAnswer(field, value) ?? problem('invalid');
  }
  if (field.type === 'number') {
    if (!/^-?\d{1,15}$/.test(text)) return problem('invalid');
    const number = Number(text);
    if (field.min !== undefined && number < field.min) return problem('tooSmall');
    if (field.max !== undefined && number > field.max) return problem('tooBig');
    return number;
  }
  return readAnswer(field, text) ?? problem('invalid');
}

interface AnswerProblem {
  problem: AnswerError;
}
const problem = (code: AnswerError): AnswerProblem => ({ problem: code });
const isProblem = (value: Answer | AnswerProblem): value is AnswerProblem =>
  typeof value === 'object' && !Array.isArray(value);

/**
 * Validates what was typed against the form in force. Every field that is wrong is reported, one code each; what was sent for a field the
 * form does not ask is ignored here (`unknownAnswers` tells a page drawn before the form changed).
 */
export function parseAnswers(
  template: StaffTemplate,
  raw: RawAnswers,
): { ok: true; answers: Answers } | { ok: false; errors: AnswerErrors } {
  const answers: Answers = {};
  const errors: AnswerErrors = {};
  for (const field of askedFields(template)) {
    const value = parseAnswer(field, Object.hasOwn(raw, field.id) ? (raw[field.id] ?? []) : []);
    if (value === null) {
      if (field.required) errors[field.id] = 'required';
    } else if (isProblem(value)) errors[field.id] = value.problem;
    else answers[field.id] = value;
  }
  if (JSON.stringify(answers).length > TEMPLATE_LIMITS.answers) {
    // each is short enough, all of them together are not: the longest is the one to cut
    const longest = Object.entries(answers).sort(
      ([, a], [, b]) => String(b).length - String(a).length,
    )[0];
    if (longest) errors[longest[0]] = 'tooLong';
  }
  return Object.keys(errors).length > 0 ? { ok: false, errors } : { ok: true, answers };
}

/** What was sent for fields the form does not ask (any more). */
export function unknownAnswers(template: StaffTemplate, raw: RawAnswers): string[] {
  const asked = new Set(askedFields(template).map(({ id }) => id));
  return Object.keys(raw).filter((id) => !asked.has(id));
}

/** The answers to write: the new ones over the stored, so that those of a field that was taken out are kept. */
export function mergeAnswers(template: StaffTemplate, stored: unknown, answers: Answers): Answers {
  const kept: Answers = {};
  const asked = new Set(askedFields(template).map(({ id }) => id));
  if (typeof stored === 'object' && stored !== null && !Array.isArray(stored)) {
    for (const [id, value] of Object.entries(stored)) {
      if (isFieldId(id) && !asked.has(id)) kept[id] = value as Answer;
    }
  }
  return { ...kept, ...answers };
}

/** Changing a type keeps the answers only where none can be lost. */
export function typeKeepsAnswers(from: FieldType, to: FieldType): boolean {
  return (
    from === to ||
    (from === 'shortText' && to === 'longText') ||
    (from === 'choice' && to === 'choices')
  );
}

/** The name of the input of a field on the page of an event, and of its errors. */
export const inputName = (id: string): `staff-${string}` => `staff-${id}`;

/** What a page sent for the fields of the form, read by their names. */
export function readRawAnswers(entries: Iterable<[string, unknown]>): RawAnswers {
  const raw: Record<string, string[]> = {};
  for (const [name, value] of entries) {
    if (!name.startsWith('staff-') || typeof value !== 'string') continue;
    const id = name.slice('staff-'.length);
    if (isFieldId(id)) (raw[id] ??= []).push(value);
  }
  return raw;
}

/**
 * Where the answers of a new event start: what the same person said for their last event, where the form asks to keep it, and their own
 * login where it asks for one. What is started from the event itself is filled by the page while it is typed (`startFromEvent`).
 */
export function startingAnswers(
  template: StaffTemplate,
  last: unknown,
  login: string,
): { raw: RawAnswers; kept: string[] } {
  const before = readAnswers(template, last);
  const raw: Record<string, string[]> = {};
  const kept: string[] = [];
  for (const field of askedFields(template)) {
    if (field.answer !== 'prefilled') continue;
    const answer = field.source === 'lastAnswer' ? before[field.id] : undefined;
    if (answer !== undefined) {
      raw[field.id] = rawAnswerOf(answer);
      kept.push(field.id);
    } else if (field.source === 'authorLogin' || field.format === 'login') raw[field.id] = [login];
  }
  return { raw, kept };
}

/** What is being typed of an event, as a field that starts from it takes it. */
export interface TypedEvent {
  title: string;
  description: string;
  location: string;
  /** `2027-01-31T18:30`. */
  startsAt: string;
  endsAt: string;
  category: string;
  assignees: string;
}

export function startFromEvent(field: TemplateField, typed: TypedEvent): string | null {
  const day = (value: string) => value.slice(0, 10);
  const time = (value: string) => value.slice(11, 16);
  switch (field.answer === 'prefilled' ? field.source : undefined) {
    case 'title':
    case 'description':
    case 'location':
    case 'category':
    case 'assignees':
      return typed[field.source as 'title'];
    case 'startDate':
      return day(typed.startsAt);
    case 'endDate':
      return day(typed.endsAt);
    case 'startTime':
      return time(typed.startsAt);
    case 'endTime':
      return time(typed.endsAt);
    default:
      return null;
  }
}

/** An answer as the page of an event gives it back to its form. */
export function rawAnswerOf(answer: Answer | undefined): string[] {
  if (answer === undefined) return [];
  if (Array.isArray(answer)) return answer;
  if (typeof answer === 'boolean') return [answer ? 'yes' : 'no'];
  return [String(answer)];
}

export const rawAnswersOf = (answers: Answers): RawAnswers =>
  Object.fromEntries(Object.entries(answers).map(([id, answer]) => [id, rawAnswerOf(answer)]));

/** Whether two events say the same to the staff, whatever the order of their answers. */
export function sameAnswers(a: Answers | null, b: Answers | null): boolean {
  const written = (answers: Answers | null) =>
    JSON.stringify(answers && Object.entries(answers).sort(([one], [two]) => (one < two ? -1 : 1)));
  return written(a) === written(b);
}

/** What the form asks, in short: a page that was drawn with another form is told so instead of being refused field by field. */
export function templateVersion(template: StaffTemplate): string {
  const asked = askedFields(template).map(({ id, type, required, format, min, max, options }) => [
    id,
    type,
    required,
    format ?? '',
    min ?? '',
    max ?? '',
    options?.map((option) => option.id) ?? '',
  ]);
  return shortHash(JSON.stringify(asked));
}

/** FNV-1a: not a secret, only a short name for a text, to tell it from another one. */
export function shortHash(text: string): string {
  let hash = 0x811c9dc5;
  for (const char of text) {
    hash = Math.imul(hash ^ char.codePointAt(0)!, 0x01000193) >>> 0;
  }
  return hash.toString(16).padStart(8, '0');
}
