import { INTRA_AUDIENCES, INTRA_KINDS } from './intra-values';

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
}

export interface TemplateField {
  id: string;
  label: string;
  type: FieldType;
  required: boolean;
  help?: string;
  options?: FieldOption[];
  /** A text that is the login of a person: the export of one's own data looks for it. */
  format?: 'login';
  min?: number;
  max?: number;
  answer: AnswerMode;
  source?: FieldSource;
  /** What a `fixed` field always answers. */
  value?: Answer;
  /** The name of the field in the staff's own form, when it is not the label (`entry.123` for Google Forms). */
  externalName?: string;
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

/** The required fields without an answer. A box is an answer whether it is ticked or not. */
export const missingAnswers = (template: StaffTemplate, answers: Answers): TemplateField[] =>
  askedFields(template).filter(
    ({ id, type, required }) => required && type !== 'checkbox' && !Object.hasOwn(answers, id),
  );

export type AnswerError = 'required' | 'invalid' | 'tooLong' | 'tooSmall' | 'tooBig';
export type AnswerErrors = Record<string, AnswerError>;

/** What the page sends for the answers: a list of texts for each field (a box that is not ticked sends none). */
export type RawAnswers = Record<string, readonly string[]>;

function parseAnswer(field: TemplateField, raw: readonly string[]): Answer | null | AnswerProblem {
  if (field.type === 'checkbox') return raw.some((value) => value === 'on' || value === 'yes');
  if (field.type === 'choices') {
    const chosen = raw.filter((value) => value !== '');
    if (chosen.length === 0) return null;
    return readAnswer(field, chosen) ?? problem('invalid');
  }
  const text = field.type === 'longText' ? cleanText(raw[0] ?? '').trim() : cleanLine(raw[0] ?? '');
  if (text === '') return null;
  if (field.type === 'shortText' || field.type === 'longText') {
    if (text.length > TEMPLATE_LIMITS[field.type]) return problem('tooLong');
    return (
      readAnswer(field, field.format === 'login' ? text.toLowerCase() : text) ?? problem('invalid')
    );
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
  return from === to || (from === 'shortText' && to === 'longText');
}

// ---- the form every platform starts from ---------------------------------------------------------------------------------------

/** `Meet/meet_up` is `meet-meet-up`. Written in the migration of the answers too: an id here never changes. */
export const kindId = (kind: string): string => kind.toLowerCase().replace(/[^a-z0-9]+/g, '-');
export const audienceId = (audience: string): string => audience.toLowerCase();

const AUDIENCE_LABELS = {
  STUDENTS: 'Etudiants',
  PISCINERS: 'Piscineux',
  BOTH: 'Les deux',
} as const;

/**
 * The form of 42 Nice, which was written in the code before each BDE had its own. The events written before hold answers to these ids
 * (migration 20270102120000_staff_form_answers): nothing here is ever renamed.
 */
export const NICE_TEMPLATE: StaffTemplate = {
  fields: [
    {
      id: 'organizer',
      label: "Login de l'organisateur",
      type: 'shortText',
      format: 'login',
      required: true,
      answer: 'prefilled',
      source: 'lastAnswer',
    },
    {
      id: 'title',
      label: "Nom de l'event",
      type: 'shortText',
      required: true,
      answer: 'event',
      source: 'title',
    },
    {
      id: 'audience',
      label: 'Disponible pour ?',
      type: 'choice',
      required: true,
      answer: 'prefilled',
      source: 'lastAnswer',
      options: INTRA_AUDIENCES.map((audience) => ({
        id: audienceId(audience),
        label: AUDIENCE_LABELS[audience],
      })),
    },
    {
      id: 'start-date',
      label: 'Date de début',
      type: 'date',
      required: true,
      answer: 'event',
      source: 'startDate',
    },
    {
      id: 'start-time',
      label: 'Heure de début',
      type: 'time',
      required: true,
      answer: 'event',
      source: 'startTime',
    },
    {
      id: 'end-date',
      label: 'Date de fin',
      type: 'date',
      required: true,
      answer: 'event',
      source: 'endDate',
    },
    {
      id: 'end-time',
      label: 'Heure de fin',
      type: 'time',
      required: true,
      answer: 'event',
      source: 'endTime',
    },
    {
      id: 'description',
      label: "Description de l'event",
      type: 'longText',
      required: true,
      answer: 'event',
      source: 'description',
    },
    {
      id: 'location',
      label: 'Localisation',
      type: 'shortText',
      required: true,
      answer: 'event',
      source: 'location',
    },
    {
      id: 'max-people',
      label: 'Nombre max de personnes',
      type: 'number',
      min: 1,
      max: 10_000,
      required: true,
      answer: 'asked',
    },
    {
      id: 'waiting-list',
      label: "Liste d'attente",
      type: 'checkbox',
      required: false,
      answer: 'asked',
      externalName: 'Waitlist',
    },
    {
      id: 'kind',
      label: 'Genre',
      type: 'choice',
      required: true,
      answer: 'prefilled',
      source: 'lastAnswer',
      options: INTRA_KINDS.map((kind) => ({ id: kindId(kind), label: kind })),
    },
    {
      id: 'unsubscribe-hours',
      label: 'Temps avant de ne plus pouvoir se désinscrire',
      help: "(en nombre d'heures)",
      type: 'number',
      min: 0,
      max: 8_760,
      required: true,
      answer: 'prefilled',
      source: 'lastAnswer',
    },
    { id: 'keywords', label: 'Mots clés', type: 'shortText', required: true, answer: 'asked' },
  ],
};
