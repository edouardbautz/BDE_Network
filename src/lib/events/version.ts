import { createHash } from 'node:crypto';

/**
 * The version of an event, as somebody who answers a proposal read it: a hash of everything the validator sees and decides on (the text,
 * the place, the category, the dates and the rule, the people in charge, the fields of the intra). The page carries it to the buttons
 * "Approve" and "Refuse", and the server compares it with the event as it is **inside the transaction**: a proposal that its author
 * rewrote between the moment it was opened and the click is never approved, or refused, for something else than what was read (the
 * audit of v1.6.0: the new content was confirmed and announced in the validator's name). The same idea as the version of a request to
 * publish on the intra (`hashContent`), for the event as it is written.
 *
 * Pure: no database, no clock. Not a secret: it only says "changed or not".
 */
export interface VersionedEvent {
  title: string;
  description?: string | null;
  location?: string | null;
  categoryKey: string;
  startsAt: Date;
  endsAt: Date;
  repeat?: unknown;
  recurrenceUntil?: Date | null;
  assignees?: { login: string }[];
  intraOrganizerLogin?: string | null;
  intraAudience?: string | null;
  intraMaxPeople?: number | null;
  intraWaitingList?: boolean | null;
  intraKind?: string | null;
  intraUnsubscribeHours?: number | null;
  intraKeywords?: string[] | null;
}

const HASH = /^[0-9a-f]{64}$/;

export const isEventVersion = (value: unknown): value is string =>
  typeof value === 'string' && HASH.test(value);

/** Keys in a fixed order, so that the same event always gives the same text. */
function canonical(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonical);
  if (value && typeof value === 'object' && !(value instanceof Date)) {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>)
        .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
        .map(([key, inner]) => [key, canonical(inner)]),
    );
  }
  return value instanceof Date ? value.toISOString() : (value ?? null);
}

export function eventVersion(event: VersionedEvent): string {
  const content = canonical({
    title: event.title,
    description: event.description,
    location: event.location,
    category: event.categoryKey,
    startsAt: event.startsAt,
    endsAt: event.endsAt,
    repeat: event.repeat,
    recurrenceUntil: event.recurrenceUntil,
    assignees: (event.assignees ?? []).map((a) => a.login).sort(),
    intra: [
      event.intraOrganizerLogin,
      event.intraAudience,
      event.intraMaxPeople,
      event.intraWaitingList,
      event.intraKind,
      event.intraUnsubscribeHours,
      [...(event.intraKeywords ?? [])],
    ],
  });
  return createHash('sha256').update(JSON.stringify(content)).digest('hex');
}
