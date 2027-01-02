import {
  ANSWER_MODES,
  checkTemplate,
  cleanLine,
  cleanText,
  FIELD_SOURCES,
  FIELD_TYPES,
  newId,
  sourceFits,
  TEMPLATE_LIMITS,
  typeKeepsAnswers,
  type FieldSource,
  type FieldType,
  type StaffTemplate,
  type TemplateField,
} from './staff-template';
import { defaultTemplate } from './staff-template-default';

// Reading the staff's own form, so that an owner does not type it again: the questions pasted from its page, what a public Google form says of
// itself, what the official Airtable API answers, or the file of another BDE. Pure: the texts come from elsewhere and nothing in them is
// trusted. Whatever the way, the result is fields somebody reads before they are saved.

/** What a form says of one of its questions. */
export interface ReadField {
  label: string;
  help?: string;
  /** Null: the way it was read does not say. */
  type: FieldType | null;
  required: boolean;
  options?: string[];
  externalName?: string;
}

/** A field proposed for the form, and whether somebody has to look at it. */
export interface ProposedField {
  field: TemplateField;
  /** The platform guessed something, or the form did not say it. */
  unsure: boolean;
}

const cut = (text: string, max: number) => text.slice(0, max).trim();
const lineOf = (value: unknown, max: number = TEMPLATE_LIMITS.label) =>
  typeof value === 'string' ? cut(cleanLine(value), max) : '';
const helpOf = (value: unknown) =>
  typeof value === 'string' ? cut(cleanText(value), TEMPLATE_LIMITS.help) : '';
/** The choices of a question: one line each, none twice. */
const optionsOf = (values: readonly unknown[]) =>
  [...new Set(values.map((value) => lineOf(value)).filter(Boolean))].slice(
    0,
    TEMPLATE_LIMITS.options,
  );

// ---- what somebody gives: an address, or the questions themselves ----------------------------------------------------------------

/** What was put in the box where a form starts: an address that can be read, one that cannot, or the questions copied from the page. */
export function kindOfText(text: string): 'google' | 'airtable' | 'address' | 'questions' {
  const line = text.trim();
  if (googleFormAddress(line)) return 'google';
  if (/\s/.test(line)) return 'questions';
  if (airtableBaseOf(line)) return 'airtable';
  return /^https?:\/\//i.test(line) ? 'address' : 'questions';
}

// ---- the questions pasted from the page of a form ------------------------------------------------------------------------------

/** What the page of a form writes around its questions, in the languages these forms are met in. */
const CHROME =
  /^(submit|send|envoyer|soumettre|next|suivant|back|retour|clear form|effacer le formulaire|clear selection|effacer la sélection|your answer|votre réponse|required question|question obligatoire|\* ?(indicates required question|indique une question obligatoire|required|obligatoire)|add files?|ajouter un fichier|powered by.*|airtable|google forms?|report abuse|signaler.*|never submit passwords.*|n'envoyez jamais.*|this (form|content).*|ce (formulaire|contenu).*|select an option|sélectionner|choose|choisir|date|time|heure|jj\/mm\/aaaa|dd\/mm\/yyyy|mm\/dd\/yyyy|:|\d{1,2}:\d{2})$/i;

/**
 * The questions in a text copied from a form. A question that is required ends with a star, on its line or alone on the next one; when the
 * text has such questions, the lines between them are their help, but for the optional questions the platform knows (`labels`: the fields a
 * BDE already has). A text with no star is a list of questions, one on each line.
 */
export function readPasted(text: string, labels: readonly string[] = []): ReadField[] {
  const known = new Set(labels.map(plain));
  const lines = cleanText(text)
    .slice(0, 50_000)
    .split('\n')
    .map(cleanLine)
    .filter((line) => line !== '');
  const starred = (line: string) => /[^*]\s*\*$/.test(line) && !CHROME.test(line);
  const questions: { label: string; help: string[]; required: boolean }[] = [];
  const joined: string[] = [];
  for (const line of lines) {
    if (line === '*' && joined.length > 0) joined.push(`${joined.pop()} *`);
    else joined.push(line);
  }
  const stars = joined.some(starred);
  for (const line of joined) {
    if (CHROME.test(line)) continue;
    const last = questions[questions.length - 1];
    if (starred(line) || !stars) {
      questions.push({ label: line.replace(/\s*\*$/, ''), help: [], required: starred(line) });
    } else if (/\?$/.test(line) || known.has(plain(line)))
      questions.push({ label: line, help: [], required: false });
    else if (last) last.help.push(line);
  }
  return questions
    .map(({ label, help, required }) => ({
      label: lineOf(label),
      help: helpOf(help.join('\n')),
      type: null,
      required,
    }))
    .filter(({ label }) => label !== '')
    .slice(0, TEMPLATE_LIMITS.fields);
}

// ---- a public Google form ------------------------------------------------------------------------------------------------------

export type ImportProblem =
  'address' | 'private' | 'closed' | 'format' | 'unreachable' | 'token' | 'tooBig';

/** The address of a public Google form, rebuilt from its identifier: nothing else of what was typed is followed. Null for anything else. */
export function googleFormAddress(value: string): string | null {
  let url: URL;
  try {
    url = new URL(value.trim());
  } catch {
    return null;
  }
  if (url.protocol !== 'https:' || url.username || url.password || url.port) return null;
  const short = /^\/([A-Za-z0-9]{5,40})$/.exec(url.pathname);
  if (url.hostname === 'forms.gle' && short)
    return `https://forms.gle/${encodeURIComponent(short[1]!)}`;
  const form = /^\/forms\/(?:u\/\d+\/)?d\/e\/([A-Za-z0-9_-]{20,120})(?:\/|$)/.exec(url.pathname);
  return url.hostname === 'docs.google.com' && form
    ? `https://docs.google.com/forms/d/e/${encodeURIComponent(form[1]!)}/viewform`
    : null;
}

const GOOGLE_TYPES: Record<number, FieldType | null> = {
  0: 'shortText',
  1: 'longText',
  2: 'choice',
  3: 'choice',
  4: 'choices',
  5: 'choice', // a scale: its steps are choices
  9: 'date',
  10: 'time',
  18: 'choice', // a rating, the same
};
/** A title, a page, a picture, a video: not a question. */
const GOOGLE_DECOR = new Set([6, 8, 11, 12]);

const listOf = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);

/** What a Google form says of its questions, in the data its own page is drawn from. */
export function readGoogleForm(html: string): ReadField[] | ImportProblem {
  const start = html.indexOf('FB_PUBLIC_LOAD_DATA_ = ');
  if (start === -1) {
    return /accounts\.google\.com\/(v3\/)?signin|ServiceLogin/.test(html) ? 'private' : 'format';
  }
  const from = start + 'FB_PUBLIC_LOAD_DATA_ = '.length;
  const end = html.indexOf(';</script>', from);
  let data: unknown;
  try {
    data = JSON.parse(html.slice(from, end === -1 ? undefined : end));
  } catch {
    return 'format';
  }
  const items = listOf(listOf(listOf(data)[1])[1]);
  const fields: ReadField[] = [];
  for (const item of items) {
    const [, title, help, kind, inputs] = listOf(item);
    if (typeof kind !== 'number' || GOOGLE_DECOR.has(kind)) continue;
    const input = listOf(listOf(inputs)[0]);
    const entry = input[0];
    const label = lineOf(title);
    if (!label) continue;
    const type = GOOGLE_TYPES[kind] ?? null;
    const options = optionsOf(listOf(input[1]).map((option) => listOf(option)[0]));
    // a grid is several questions in one, and a file cannot be filled in from an address: somebody looks at it
    const fillable = typeof entry === 'number' && type !== null;
    fields.push({
      label,
      help: helpOf(help),
      type,
      required: input[2] === 1 || input[2] === true,
      ...(options.length > 0 && { options }),
      ...(fillable && { externalName: `entry.${entry}` }),
    });
  }
  return fields.length > 0 ? fields : 'format';
}

// ---- the official Airtable API -------------------------------------------------------------------------------------------------

/** The identifier of the base, in any address of Airtable that holds it. */
export const airtableBaseOf = (value: string): string | null =>
  /(?:^|\/)(app[A-Za-z0-9]{14})(?:[/?#]|$)/.exec(value.trim())?.[1] ?? null;

const AIRTABLE_TYPES: Record<string, FieldType> = {
  singleLineText: 'shortText',
  email: 'shortText',
  url: 'shortText',
  phoneNumber: 'shortText',
  multilineText: 'longText',
  richText: 'longText',
  number: 'number',
  currency: 'number',
  percent: 'number',
  rating: 'number',
  duration: 'number',
  date: 'date',
  dateTime: 'date',
  checkbox: 'checkbox',
  singleSelect: 'choice',
  multipleSelects: 'choices',
};
/** What Airtable writes by itself: no form asks it. */
const AIRTABLE_COMPUTED =
  /^(formula|rollup|count|multipleLookupValues|lookup|createdTime|lastModifiedTime|createdBy|lastModifiedBy|autoNumber|button|aiText|externalSyncSource)$/;

export interface ReadTable {
  name: string;
  fields: ReadField[];
}

/** The tables of a base and their fields, as the API says them. It tells neither what the form requires nor its order. */
export function readAirtable(answer: unknown): ReadTable[] | ImportProblem {
  const tables = (answer as { tables?: unknown } | null)?.tables;
  if (!Array.isArray(tables)) return 'format';
  const read = tables.flatMap((table: unknown): ReadTable[] => {
    const { name, fields } = (table ?? {}) as { name?: unknown; fields?: unknown };
    const known = listOf(fields).flatMap((field): ReadField[] => {
      const { name: label, type, description, options } = (field ?? {}) as Record<string, unknown>;
      // the name is the one the address has to hold, to the character
      if (typeof label !== 'string' || lineOf(label) !== label || label === '') return [];
      if (typeof type !== 'string' || AIRTABLE_COMPUTED.test(type)) return [];
      const choices = optionsOf(
        listOf((options as { choices?: unknown } | undefined)?.choices).map(
          (choice) => (choice as { name?: unknown } | null)?.name,
        ),
      );
      return [
        {
          label,
          help: helpOf(description),
          type: AIRTABLE_TYPES[type] ?? null,
          required: false,
          ...(choices.length > 0 && { options: choices }),
          externalName: label,
        },
      ];
    });
    return known.length > 0 ? [{ name: lineOf(name) || '-', fields: known }] : [];
  });
  return read.length > 0 ? read : 'format';
}

// ---- what was read, as fields of the form --------------------------------------------------------------------------------------

const plain = (text: string) =>
  text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

/** The questions every staff asks, in the words they are met in: each becomes the field the platform already knows. */
const KNOWN: readonly [id: string, words: RegExp][] = [
  ['organizer', /\b(organisateur|organisatrice|organizer|organiser|login)\b/],
  ['start-date', /\b(date de debut|start date|date of start|debut le)\b|^date$/],
  ['start-time', /\b(heure de debut|start time|debut a)\b|^(heure|time)$/],
  ['end-date', /\b(date de fin|end date)\b/],
  ['end-time', /\b(heure de fin|end time)\b/],
  ['description', /\bdescription\b/],
  ['location', /\b(lieu|localisation|location|salle|room|place)\b/],
  ['waiting-list', /\b(liste d attente|waiting list|waitlist)\b/],
  [
    'max-people',
    /\b(nombre (max|maximum|maximal)|max people|maximum number|places|capacite|capacity)\b/,
  ],
  ['unsubscribe-hours', /\b(desinscrire|desinscription|unsubscribe|unsubscribing)\b/],
  ['audience', /\b(disponible pour|available for|public|audience)\b/],
  ['keywords', /\b(mots? cles?|keywords?|tags?)\b/],
  ['title', /\b(nom|titre|name|title)\b/],
  ['kind', /\b(genre|kind|type)\b/],
];

/** A type a question can take over from what the platform knows of it: an Airtable that takes a number as a text still gets the number. */
function typeFor(read: FieldType | null, known: TemplateField | undefined): FieldType {
  if (!known) return read ?? 'shortText';
  if (read === null) return known.type;
  const { source } = known;
  if (known.answer === 'event' && source)
    return sourceFits(source, read, 'event') ? read : known.type;
  const written = read === 'shortText' || read === 'longText';
  if (written && (known.type === 'number' || known.format)) return known.type;
  return read;
}

/**
 * The fields proposed for what was read. A field the BDE already has keeps its id, and with it the answers the events gave (`current`); a
 * question every staff asks takes the source the platform knows. What is a guess is marked, for the person to look at.
 */
export function proposeFields(
  read: readonly ReadField[],
  current: StaffTemplate,
  locale: string,
): ProposedField[] {
  const usual = new Map(defaultTemplate(locale).fields.map((field) => [field.id, field]));
  const used = new Set<string>();
  const reserved = new Set(current.fields.map(({ id }) => id));
  const names = new Set<string>();

  return read.slice(0, TEMPLATE_LIMITS.fields).map((question): ProposedField => {
    const label = plain(question.label);
    const free = ({ id }: TemplateField) => !used.has(id);
    const same = current.fields.find(
      (field) =>
        free(field) &&
        ((question.externalName !== undefined && field.externalName === question.externalName) ||
          plain(field.label) === label),
    );
    const guess = KNOWN.find(([id, words]) => !used.has(id) && words.test(label))?.[0];
    const known =
      same ?? current.fields.find((f) => f.id === guess && free(f)) ?? usual.get(guess ?? '');
    const type = typeFor(question.type, known);
    const keeps = known !== undefined && typeKeepsAnswers(known.type, type);
    const id = keeps ? known.id : newId(question.label, new Set([...used, ...reserved]));
    used.add(id);

    const source: FieldSource | undefined =
      known?.source && sourceFits(known.source, type, known.answer) ? known.source : undefined;
    const answer = known && known.answer !== 'fixed' && source ? known.answer : 'asked';
    const isChoice = type === 'choice' || type === 'choices';
    const before = known?.options ?? [];
    const taken = new Set(before.map((option) => option.id));
    const met = new Set<string>();
    const options =
      question.options?.map((name) => {
        const option = before.find(
          (one) => !met.has(one.id) && plain(one.externalName ?? one.label) === plain(name),
        );
        const optionId = option?.id ?? newId(name, taken);
        taken.add(optionId);
        met.add(optionId);
        return { id: optionId, label: name };
      }) ?? (isChoice ? before : []);
    // a list whose choices nobody knows is a text until somebody writes them
    const shown: FieldType = isChoice && options.length === 0 ? 'shortText' : type;
    // pasted questions do not say the name a field has over there: the one that was written for it stays
    const name = question.externalName ?? same?.externalName;
    const externalName = name && !names.has(name) ? name : undefined;
    if (externalName) names.add(externalName);
    const field: TemplateField = {
      id,
      label: question.label,
      type: shown,
      required: question.required,
      answer,
      ...(question.help && { help: question.help }),
      ...(isChoice && options.length > 0 && { options }),
      ...(known?.format && shown === 'shortText' && { format: known.format }),
      ...(shown === 'number' &&
        known?.type === 'number' && {
          ...(known.min !== undefined && { min: known.min }),
          ...(known.max !== undefined && { max: known.max }),
        }),
      ...(answer !== 'asked' && source && { source }),
      ...(externalName && { externalName }),
    };
    return { field, unsure: question.type === null ? !known : shown !== question.type || !known };
  });
}

// ---- the file a BDE gives to another -------------------------------------------------------------------------------------------

const FILE_KIND = 'bde-network-staff-form';
export const FILE_MAX_BYTES = 300_000;

/** The form as a file: the fields alone, never an address, a login or an answer. */
export const writeFormFile = (template: StaffTemplate): string =>
  `${JSON.stringify({ kind: FILE_KIND, version: 1, fields: template.fields }, null, 2)}\n`;

type Check = (value: unknown) => boolean;
const isText: Check = (value) => typeof value === 'string';
const among =
  (values: readonly string[]): Check =>
  (value) =>
    typeof value === 'string' && values.includes(value);
const listWith =
  (check: Check): Check =>
  (value) =>
    Array.isArray(value) && value.every(check);
/** An object with these keys and no other, those of `needed` among them. */
const shape =
  (needed: Record<string, Check>, optional: Record<string, Check>): Check =>
  (value) =>
    typeof value === 'object' &&
    value !== null &&
    Object.keys(needed).every((key) => Object.hasOwn(value, key)) &&
    Object.entries(value).every(([key, inner]) => {
      const checks = Object.hasOwn(needed, key) ? needed : optional;
      return Object.hasOwn(checks, key) && checks[key]!(inner);
    });

/** The same shape as `staffTemplateSection` of the configuration, without Zod: the browser reads the file (a test holds the two together). */
const isForm = listWith(
  shape(
    {
      id: isText,
      label: isText,
      type: among(FIELD_TYPES),
      required: (value) => typeof value === 'boolean',
      answer: among(ANSWER_MODES),
    },
    {
      help: isText,
      options: listWith(shape({ id: isText, label: isText }, { externalName: isText })),
      format: among(['login', 'list']),
      min: Number.isFinite,
      max: Number.isFinite,
      source: among(FIELD_SOURCES),
      value: (value) =>
        ['string', 'number', 'boolean'].includes(typeof value) || listWith(isText)(value),
      externalName: isText,
      externalAlways: (value) => typeof value === 'boolean',
    },
  ),
);

/** The fields of such a file; null when it is not one, or holds something a form cannot have. */
export function readFormFile(text: string): StaffTemplate | null {
  if (text.length > FILE_MAX_BYTES) return null;
  let file: { kind?: unknown; version?: unknown; fields?: unknown } | null;
  try {
    file = JSON.parse(text) as typeof file;
  } catch {
    return null;
  }
  if (file?.kind !== FILE_KIND || file.version !== 1) return null;
  if (!isForm(file.fields)) return null;
  const template = { fields: file.fields as TemplateField[] };
  return checkTemplate(template) === null ? template : null;
}

/** What a new form does to the answers the events already gave. */
export function changeOfForm(
  before: StaffTemplate,
  after: StaffTemplate,
): { kept: string[]; added: string[]; removed: string[] } {
  const ids = (template: StaffTemplate) => new Set(template.fields.map(({ id }) => id));
  const [had, has] = [ids(before), ids(after)];
  const labels = (template: StaffTemplate, keep: (id: string) => boolean) =>
    template.fields.filter(({ id }) => keep(id)).map(({ label }) => label);
  return {
    kept: labels(after, (id) => had.has(id)),
    added: labels(after, (id) => !had.has(id)),
    removed: labels(before, (id) => !has.has(id)),
  };
}
