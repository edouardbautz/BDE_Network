import { sameContent, type IntraContent, type IntraDate } from './intra-request';
import { contentOfDate, type StaffForm } from './staff-form';

// Where each date of an event stands with the staff's form. What was sent is kept in the request (`publishedContent`), like what the intra
// holds when the staff publishes from the platform: the difference with the event as it is now says what there is to send.

/** What a date keeps of the event as it was when the date was sent, when the event was sent again since with other words. */
type Shared = NonNullable<IntraDate['sentAs']>;

const sharedOf = ({ title, description, location, fields }: Shared): Shared => ({
  title,
  description,
  location,
  fields,
});

const sameShared = (a: Shared, b: Shared) =>
  sameContent({ ...sharedOf(a), dates: [] }, { ...sharedOf(b), dates: [] });

/** What was sent, once one more date is: the others keep what was sent of them. */
export function withDateSent(
  sent: IntraContent | null,
  content: IntraContent,
  date: IntraDate,
): IntraContent {
  const others = (sent?.dates ?? [])
    .filter((known) => known.start !== date.start)
    .map((known): IntraDate => {
      const { sentAs, ...own } = known;
      const then = sentAs ?? sharedOf(sent!);
      return sameShared(then, content) ? own : { ...own, sentAs: then };
    });
  const dates = [...others, date].sort((a, b) => a.start.localeCompare(b.start));
  return { ...sharedOf(content), dates };
}

export interface DateToSend {
  date: IntraDate;
  /** The date as it was sent, when it was: it changed since. */
  before: IntraContent | null;
  after: IntraContent;
}

export interface DatesState {
  /** The dates to come that the staff does not have, or has in another state. */
  toSend: DateToSend[];
  /** How many dates to come the staff has as they are. */
  upToDate: number;
  /** The dates to come the staff has and that no longer are: it has to be told. */
  gone: IntraDate[];
}

/** Where the dates stand, one by one. A date that is over is no longer worth a sending. */
export function datesState(
  sent: IntraContent | null,
  content: IntraContent,
  now: Date,
): DatesState {
  const ahead = (date: IntraDate) => new Date(date.end) > now;
  const known = new Map((sent?.dates ?? []).map((date) => [date.start, date]));
  const state: DatesState = { toSend: [], upToDate: 0, gone: [] };
  for (const date of content.dates.filter(ahead)) {
    const was = known.get(date.start);
    const after = contentOfDate(content, date);
    const before = was && sent ? contentOfDate(sent, was) : null;
    if (before && sameContent(before, after)) state.upToDate += 1;
    else state.toSend.push({ date, before, after });
  }
  const current = new Set(content.dates.map((date) => date.start));
  state.gone = (sent?.dates ?? []).filter((date) => ahead(date) && !current.has(date.start));
  return state;
}

/** Whether the staff has the event as it is now: a date that is over, and that it never received, no longer counts. */
export function staffIsUpToDate(
  sent: IntraContent | null,
  content: IntraContent,
  now: Date,
): boolean {
  if (sent === null) return false;
  if (sameContent(sent, content)) return true;
  const state = datesState(sent, content, now);
  return state.toSend.length === 0 && state.gone.length === 0;
}

/** The start of the next date the staff still has to receive, or null: nothing to send, or nothing to come. */
export function nextToSend(
  form: Pick<StaffForm, 'series'>,
  sent: IntraContent | null,
  content: IntraContent,
  now: Date,
): IntraDate | null {
  if (staffIsUpToDate(sent, content, now)) return null;
  const dates =
    form.series === 'date' && content.dates.length > 1
      ? datesState(sent, content, now).toSend.map(({ date }) => date)
      : content.dates;
  return dates.find((date) => new Date(date.start) > now) ?? null;
}
