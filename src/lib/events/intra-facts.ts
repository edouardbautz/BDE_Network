import { parseMarkdown } from '@/lib/markdown';
import { markdownToText } from '@/lib/markdown-text';
import { truncate } from '@/lib/notifications/text';
import {
  dateSourceOf,
  dateValues,
  diffContent,
  fieldText,
  type IntraContent,
  type IntraDate,
} from './intra-request';
import type { IntraFacts, Translate } from './messages';

/**
 * What the messages about the publication on the intra say of the event, written in the language of the BDE: the fields of the intra's
 * form, what changed since the event was published, why a request was taken back. Plain text (every channel makes it harmless).
 */

/** The longest value of a changed field a line quotes: a description may be long, the page has the rest. */
const VALUE_PREVIEW = 160;

const plainText = (description: string) => markdownToText(parseMarkdown(description));

const words = (t: Translate) => ({ yes: t('intraFields.yes'), no: t('intraFields.no') });

/** One date as the staff reads it in the intra's form: `05/10/2026 18:00 → 20:00` (the end day only when it is another one). */
export function dateText(date: IntraDate, timeZone: string): string {
  const v = dateValues(date, timeZone);
  const end = v.endDate === v.startDate ? v.endTime : `${v.endDate} ${v.endTime}`;
  return `${v.startDate} ${v.startTime} → ${end}`;
}

/** The answers of the staff's form that the event card does not show already, as label and value. */
export function intraFieldLines(
  content: IntraContent,
  t: Translate,
): { label: string; value: string }[] {
  const onTheCard = ['title', 'description', 'location'];
  return content.fields
    .filter((field) => !dateSourceOf(field) && !onTheCard.includes(field.from ?? ''))
    .map((field) => ({ label: field.label, value: fieldText(field, words(t)) }))
    .filter(({ value }) => value !== '');
}

/** What differs between what the intra holds and what the event is now, one line each: old and new value, dates to remove and to add. */
export function intraChangeLines(
  before: IntraContent,
  after: IntraContent,
  t: Translate,
  timeZone: string,
): string[] {
  const change = diffContent(before, after, words(t));
  const lines = change.fields.map(({ field, before: was, after: now }) => {
    // A description is quoted without its marks, unless they are all that changed.
    const unmarked = field.from === 'description' && plainText(was) !== plainText(now);
    const quoted = (value: string) =>
      value === '' ? '—' : truncate(unmarked ? plainText(value) : value, VALUE_PREVIEW);
    return t('embed.changes.field', {
      label: field.label,
      before: quoted(was),
      after: quoted(now),
    });
  });
  for (const date of change.removed) {
    lines.push(t('embed.changes.removed', { date: dateText(date, timeZone) }));
  }
  for (const date of change.added) {
    lines.push(t('embed.changes.added', { date: dateText(date, timeZone) }));
  }
  for (const { after: date } of change.edited) {
    lines.push(t('embed.changes.edited', { date: dateText(date, timeZone) }));
  }
  return lines;
}

/** Why a request was taken back, as a sentence. */
export type IntraCause = 'draft' | 'deleted' | 'dates';

export const causeText = (cause: IntraCause, t: Translate): string => t(`embed.cause.${cause}`);

const NO_FACTS: IntraFacts = {
  requestedByName: null,
  actorName: null,
  comment: null,
  cause: null,
  intraUrl: null,
  fields: [],
  changes: [],
};

/** The facts of a message, from what is known: whatever is not given is absent. */
export const intraFacts = (given: Partial<IntraFacts>): IntraFacts => ({ ...NO_FACTS, ...given });
