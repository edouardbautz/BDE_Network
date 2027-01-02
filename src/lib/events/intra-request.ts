import { createHash } from 'node:crypto';
import type { IntraRequestStatus } from '@/generated/prisma/client';
import { resolveOccurrences } from './series';
import {
  dateSourceOf,
  fieldText,
  OWN_TEXTS,
  saidFields,
  type BoxWords,
  type DateSource,
  type IntraContent,
  type IntraDate,
  type IntraSource,
  type OwnText,
  type SaidField,
  type StaffContext,
} from './staff-content';
import {
  askedFields,
  FIELD_SOURCES,
  FIELD_TYPES,
  type Answer,
  type StaffTemplate,
} from './staff-template';
import { toLocalDateTime } from './time';

export * from './staff-content';

// What the school's staff is asked to publish on the intra, and where that stands (see "The staff publishes on the intra" in
// docs/architecture.md). Pure: the database side is `intra-sync.ts`, the pages and actions use only this and that.

/** Where a request stands: the statuses of the table, and the words the pages use for them. */
export const INTRA_STATUSES: readonly IntraRequestStatus[] = [
  'PENDING',
  'PUBLISHED',
  'OUTDATED',
  'REFUSED',
];

/** Waits for the staff: a first publication, or an update of what is already there. */
export function needsStaff(status: IntraRequestStatus): boolean {
  return status === 'PENDING' || status === 'OUTDATED';
}

/** The event is on the intra (and may have changed since). */
export function isOnIntra(status: IntraRequestStatus): boolean {
  return status === 'PUBLISHED' || status === 'OUTDATED';
}

export type IntraReadiness =
  { ok: true; content: IntraContent } | { ok: false; reason: 'fieldsMissing' | 'notPublished' };

/** Whether an event was given the answers of the staff's form once: one that was not is asked before anything is sent. */
export const wasAsked = (template: StaffTemplate, formAnswers: unknown): boolean =>
  (formAnswers ?? null) !== null || !askedFields(template).some(({ required }) => required);

/**
 * The content to publish for an event, or why there is none yet: nobody filled the staff's form, or no date is published. A field that was
 * added to the form since is no reason: an event that is published stays published, and the field is asked at its next edit.
 */
export function intraReadiness(event: IntraSource, context: StaffContext): IntraReadiness {
  const { template, timeZone } = context;
  if (!wasAsked(template, event.formAnswers)) return { ok: false, reason: 'fieldsMissing' };
  const fields = saidFields(event, context);
  const said = (key: OwnText) => key === 'title' || fields.some(({ from }) => from === key);
  const dates: IntraDate[] = [];
  for (const date of resolveOccurrences(event, timeZone)) {
    if (date.cancelled || date.status !== 'CONFIRMED') continue;
    const own: IntraDate = { start: date.start.toISOString(), end: date.end.toISOString() };
    for (const key of OWN_TEXTS) {
      const text = date[key] ?? '';
      if (said(key) && text !== (event[key] ?? '')) own[key] = text;
    }
    dates.push(own);
  }
  if (dates.length === 0) return { ok: false, reason: 'notPublished' };
  return { ok: true, content: { title: event.title, fields, dates } };
}

/** The content written the same way every time (fixed order of keys), whatever built it: what is hashed. */
export function canonicalContent(content: IntraContent): string {
  return JSON.stringify({
    ...canonicalShared(content),
    dates: content.dates.map((date) => ({
      start: date.start,
      end: date.end,
      title: date.title ?? null,
      description: date.description ?? null,
      location: date.location ?? null,
      // absent (and so not written) everywhere but in what was sent a date at a time
      sentAs: date.sentAs && canonicalShared(date.sentAs),
    })),
  });
}

const canonicalShared = ({ title, fields }: Omit<IntraContent, 'dates'>) => ({
  title,
  fields: fields.map(({ id, label, type, value, text, from, open }) => [
    id,
    label,
    type,
    value,
    text ?? null,
    from ?? null,
    open ?? false,
  ]),
});

/** SHA-256 of the canonical content, in hexadecimal: the version of an event a staff member had in front of them. */
export function hashContent(content: IntraContent): string {
  return createHash('sha256').update(canonicalContent(content)).digest('hex');
}

/**
 * Whether the staff has what the event says (`before`: what it received). The form itself may have changed in between, and that alone is no
 * news for an event it already has: see `changedFields`.
 */
export function sameContent(before: IntraContent | null, after: IntraContent | null): boolean {
  if (before === null || after === null) return before === after;
  return (
    changedFields(before, after).length === 0 &&
    Object.values(datesChange(before, after)).every((dates) => dates.length === 0)
  );
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

const INVALID = Symbol('invalid');

/** A text that may be absent: itself, undefined, or INVALID for anything else. */
function optionalText(value: unknown): string | undefined | typeof INVALID {
  if (value === undefined || value === null) return undefined;
  return typeof value === 'string' ? value : INVALID;
}

const isOneOf = <T extends string>(all: readonly T[], value: unknown): value is T =>
  (all as readonly unknown[]).includes(value);

const isAnswer = (value: unknown): value is Answer | null =>
  value === null ||
  ['string', 'number', 'boolean'].includes(typeof value) ||
  (Array.isArray(value) && value.every((one) => typeof one === 'string'));

function readField(entry: unknown): SaidField | null {
  if (!isRecord(entry)) return null;
  const { id, label, type, value, text, from, open } = entry;
  if (typeof id !== 'string' || typeof label !== 'string' || !isOneOf(FIELD_TYPES, type)) {
    return null;
  }
  if (!isAnswer(value) || (text !== undefined && typeof text !== 'string')) return null;
  if (from !== undefined && from !== 'fixed' && !isOneOf(FIELD_SOURCES, from)) return null;
  return {
    id,
    label,
    type,
    value,
    ...(text !== undefined && { text }),
    ...(from !== undefined && { from }),
    ...(open === true && { open }),
  };
}

/** What a stored `publishedContent` holds, or null when it is not a content (never trusted: it is JSON). */
export function readContent(value: unknown): IntraContent | null {
  if (!isRecord(value) || !Array.isArray(value.fields) || !Array.isArray(value.dates)) return null;
  const { title } = value;
  const fields = value.fields.map(readField);
  if (typeof title !== 'string' || !fields.every((field) => field !== null)) return null;
  const dates: IntraDate[] = [];
  for (const entry of value.dates) {
    if (!isRecord(entry) || typeof entry.start !== 'string' || typeof entry.end !== 'string') {
      return null;
    }
    const title = optionalText(entry.title);
    const own = optionalText(entry.description);
    const place = optionalText(entry.location);
    if (title === INVALID || own === INVALID || place === INVALID) return null;
    const date: IntraDate = { start: entry.start, end: entry.end };
    if (title !== undefined) date.title = title;
    if (own !== undefined) date.description = own;
    if (place !== undefined) date.location = place;
    if (entry.sentAs !== undefined) {
      const then = isRecord(entry.sentAs) ? readContent({ ...entry.sentAs, dates: [] }) : null;
      if (!then) return null;
      date.sentAs = { title: then.title, fields: then.fields };
    }
    dates.push(date);
  }
  return { title, fields, dates };
}

// ---- what the page shows -------------------------------------------------------------------------------------------

const two = (value: number) => String(value).padStart(2, '0');

/** `DD/MM/YYYY`, in the BDE's time zone, whatever the language of the interface: it is what the intra's form takes. */
export function intraDay(iso: string, timeZone: string): string {
  const { day, month, year } = toLocalDateTime(new Date(iso), timeZone);
  return `${two(day)}/${two(month)}/${year}`;
}

/** `HH:mm` in the BDE's time zone. */
export function intraTime(iso: string, timeZone: string): string {
  const { hour, minute } = toLocalDateTime(new Date(iso), timeZone);
  return `${two(hour)}:${two(minute)}`;
}

/** The four values to copy for a date. */
export function dateValues(date: IntraDate, timeZone: string): Record<DateSource, string> {
  return {
    startDate: intraDay(date.start, timeZone),
    startTime: intraTime(date.start, timeZone),
    endDate: intraDay(date.end, timeZone),
    endTime: intraTime(date.end, timeZone),
  };
}

/** What differs between what the staff received and what the event is now. */
export interface ContentChange {
  /** The fields that are not dates, with what the staff received and the answer now (as `fieldText` writes them). */
  fields: { field: SaidField; before: string; after: string }[];
  /** Dates the staff has that the event no longer has, and dates it has that the staff does not. A date that moved is both. */
  removed: IntraDate[];
  added: IntraDate[];
  /** Dates that stay but whose own title, description or place changed. */
  edited: { before: IntraDate; after: IntraDate }[];
}

const written = (value: Answer | null) =>
  JSON.stringify(Array.isArray(value) ? [...value].sort() : value);

/**
 * The fields whose answer changed. The form may not be the one the staff received the event with, and that is no change of the event: a field
 * that was taken out, one that was added and that nobody answered since, another name for a field or a choice.
 */
function changedFields(
  before: IntraContent,
  after: IntraContent,
): { was: SaidField | null; now: SaidField }[] {
  const known = new Map(before.fields.map((field) => [field.id, field]));
  return after.fields.flatMap((now): { was: SaidField | null; now: SaidField }[] => {
    if (dateSourceOf(now) || now.open) return [];
    const was = known.get(now.id) ?? null;
    if (!was) {
      const said = !now.from && now.value !== null && now.value !== false;
      return said ? [{ was, now }] : [];
    }
    return written(was.value) === written(now.value) ? [] : [{ was, now }];
  });
}

const dateKey = (date: IntraDate) => `${date.start}|${date.end}`;

function datesChange(
  before: IntraContent,
  after: IntraContent,
): Pick<ContentChange, 'removed' | 'added' | 'edited'> {
  const has = (content: IntraContent, key: OwnText) =>
    content.fields.some(({ from }) => from === key);
  // a text only one of the two forms asks for says nothing of the event
  const shared = OWN_TEXTS.filter((key) => has(before, key) && has(after, key));
  const ownTexts = (date: IntraDate) => JSON.stringify(shared.map((key) => date[key] ?? null));
  const earlier = new Map(before.dates.map((date) => [dateKey(date), date] as const));
  const later = new Map(after.dates.map((date) => [dateKey(date), date] as const));
  return {
    removed: before.dates.filter((date) => !later.has(dateKey(date))),
    added: after.dates.filter((date) => !earlier.has(dateKey(date))),
    edited: after.dates.flatMap((date) => {
      const was = earlier.get(dateKey(date));
      return was && ownTexts(was) !== ownTexts(date) ? [{ before: was, after: date }] : [];
    }),
  };
}

export function diffContent(
  before: IntraContent,
  after: IntraContent,
  words: BoxWords,
): ContentChange {
  return {
    fields: changedFields(before, after).map(({ was, now }) => ({
      field: now,
      before: was ? fieldText(was, words) : '',
      after: fieldText(now, words),
    })),
    ...datesChange(before, after),
  };
}

export function isEmptyChange(change: ContentChange): boolean {
  return (
    change.fields.length === 0 &&
    change.removed.length === 0 &&
    change.added.length === 0 &&
    change.edited.length === 0
  );
}

// ---- answers ---------------------------------------------------------------------------------------------------------

/** The link the staff may give when publishing: an https address of the intra (any of its sites), nothing else. It is
 * shown to members, so it is read strictly (no credentials, no port, no other host) and written the way the database checks it. */
export const INTRA_URL_MAX_LENGTH = 300;

export function parseIntraUrl(input: unknown): { ok: true; value: string | null } | { ok: false } {
  const text = typeof input === 'string' ? input.trim() : '';
  if (text === '') return { ok: true, value: null };
  if (text.length > INTRA_URL_MAX_LENGTH) return { ok: false };
  let url: URL;
  try {
    url = new URL(text);
  } catch {
    return { ok: false };
  }
  const host = url.hostname.toLowerCase();
  const onIntra = host === 'intra.42.fr' || host.endsWith('.intra.42.fr');
  if (
    url.protocol !== 'https:' ||
    !onIntra ||
    url.username !== '' ||
    url.password !== '' ||
    url.port !== ''
  ) {
    return { ok: false };
  }
  const value = url.href;
  // What the database accepts: no space, `<`, `>` or quote survives the normalisation, but say it twice.
  if (value.length > INTRA_URL_MAX_LENGTH || /[\s<>"]/.test(value)) return { ok: false };
  return { ok: true, value };
}
