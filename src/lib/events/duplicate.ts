import type { DraftVisibility } from './occurrences';
import { resolveOccurrences, type EventRecord, type ResolvedOccurrence } from './series';

/**
 * Duplicating an event: the form of a new event opened on what another one says (`/events/new?from=<id>&occ=<date>`). It is a new
 * event like any other: the same page, the same action and the same rights as creating one. What is copied is what a person would
 * type again (the texts, the place, the category, the members in charge, the fields of the intra); what is not is everything that
 * belongs to the life of the first one (its dates, its repetition, its status, its answers, its request for the intra).
 *
 * Pure: no database, no clock.
 */

/** The dates of an event a reader may see: all of them for who sees what is not published (or for their own event), else the
 * confirmed ones. The event itself was already checked (`getVisibleEvent`): a draft may be readable for one confirmed date only. */
export function readableDates(
  event: EventRecord,
  visibility: DraftVisibility,
  timeZone: string,
): ResolvedOccurrence[] {
  const dates = resolveOccurrences(event, timeZone);
  const seesUnpublished =
    visibility.includeDrafts ||
    (visibility.ownLogin !== undefined && visibility.ownLogin === event.authorLogin);
  return seesUnpublished ? dates : dates.filter((date) => date.status === 'CONFIRMED');
}

const ID = /^[A-Za-z0-9_-]{1,64}$/;

/** The event an address or a form says it is copied from: its id, '' when none is named, null for what cannot be an id. */
export function sourceIdOf(value: unknown): string | null {
  const id = Array.isArray(value) ? value[0] : value;
  if (id === undefined || id === null || id === '') return '';
  return typeof id === 'string' && ID.test(id) ? id : null;
}

/** The date to copy: the one asked for, else the first the reader may see; null when there is none. */
export function dateToCopy(
  event: EventRecord,
  requested: string | string[] | undefined,
  visibility: DraftVisibility,
  timeZone: string,
): ResolvedOccurrence | null {
  const dates = readableDates(event, visibility, timeZone);
  const key = Array.isArray(requested) ? requested[0] : requested;
  return dates.find((date) => String(date.originalStart.getTime()) === key) ?? dates[0] ?? null;
}

/** What the form starts from. The date is left empty: it is what makes the copy another event, so it is chosen, never guessed. The
 * members who left and the categories that no longer exist are left out, since the server would refuse them. */
export function copiedFields(
  date: ResolvedOccurrence,
  offered: { categoryKeys: readonly string[]; memberLogins: readonly string[] },
) {
  return {
    title: date.title,
    description: date.description ?? '',
    location: date.location ?? '',
    categoryKey: offered.categoryKeys.includes(date.categoryKey)
      ? date.categoryKey
      : (offered.categoryKeys[0] ?? ''),
    startsAt: '',
    endsAt: '',
    assigneeLogins: date.assignees
      .map((assignee) => assignee.login)
      .filter((login) => offered.memberLogins.includes(login)),
  };
}
