import { describe, expect, it } from 'vitest';
import { readContent, type IntraContent, type IntraDate } from './intra-request';
import { datesState, nextToSend, staffIsUpToDate, withDateSent } from './staff-form-state';

const NOW = new Date('2027-01-10T00:00:00Z');
const date = (day: string, own: Partial<IntraDate> = {}): IntraDate => ({
  start: `2027-${day}T17:00:00.000Z`,
  end: `2027-${day}T19:00:00.000Z`,
  ...own,
});
const PAST = date('01-04');
const [A, B, C] = [date('01-11'), date('01-18'), date('01-25')];

const content = (over: Partial<IntraContent> = {}): IntraContent => ({
  title: 'Jeux',
  description: 'Une soirée',
  location: 'Salle B',
  fields: {
    organizerLogin: 'cmartin',
    audience: 'BOTH',
    maxPeople: 30,
    waitingList: false,
    kind: 'Association',
    unsubscribeHours: 0,
    keywords: ['jeux'],
  },
  dates: [PAST, A, B, C],
  ...over,
});
const starts = (dates: { start: string }[]) => dates.map(({ start }) => start);

describe('an event sent a date at a time', () => {
  it('is up to date once the dates to come are sent: one that is over no longer counts', () => {
    const event = content();
    let sent: IntraContent | null = null;
    expect(staffIsUpToDate(sent, event, NOW)).toBe(false);
    for (const [index, next] of [A, B, C].entries()) {
      expect(nextToSend({ series: 'date' }, sent, event, NOW)).toEqual(next);
      sent = withDateSent(sent, event, next);
      expect(datesState(sent, event, NOW).upToDate).toBe(index + 1);
    }
    expect(staffIsUpToDate(sent, event, NOW)).toBe(true);
    expect(nextToSend({ series: 'date' }, sent, event, NOW)).toBeNull();
  });

  it('keeps what was sent of each date: after a change, a date sent again does not hide the others', () => {
    const before = content();
    const both = withDateSent(withDateSent(null, before, A), before, B);
    const moved = content({ location: 'Amphithéâtre' });
    const again = withDateSent(both, moved, A);
    const state = datesState(again, moved, NOW);
    expect(starts(state.toSend.map((one) => one.date))).toEqual([B.start, C.start]);
    expect(state.toSend[0]?.before?.location).toBe('Salle B');
    expect(state.toSend[1]?.before).toBeNull();
    // what was sent comes back whole from the database
    expect(readContent(JSON.parse(JSON.stringify(again)))).toEqual(again);
    // and a change that is undone needs nothing for the date that was sent before it
    expect(starts(datesState(again, before, NOW).toSend.map((one) => one.date))).toEqual([
      A.start,
      C.start,
    ]);
  });

  it('sees the change of one date alone', () => {
    const sent = content();
    const changed = content({ dates: [A, { ...B, location: 'Foyer' }, C] });
    const state = datesState(sent, changed, NOW);
    expect(starts(state.toSend.map((one) => one.date))).toEqual([B.start]);
    expect(state.toSend[0]?.after.location).toBe('Foyer');
  });

  it('says the dates that were sent and no longer take place, until the staff was told', () => {
    const now = content({ dates: [A, C] });
    expect(starts(datesState(content(), now, NOW).gone)).toEqual([B.start]);
    expect(staffIsUpToDate(content(), now, NOW)).toBe(false);
    // the date that is over was sent and is not there any more: nobody has to be told
    expect(datesState(content(), content({ dates: [A, B, C] }), NOW).gone).toEqual([]);
    expect(staffIsUpToDate(now, now, NOW)).toBe(true);
  });
});

describe('the next date to remind of', () => {
  it('is the next date of the event when it is sent as a whole', () => {
    expect(nextToSend({ series: 'series' }, null, content(), NOW)).toEqual(A);
    expect(nextToSend({ series: 'series' }, content({ title: 'Avant' }), content(), NOW)).toEqual(
      A,
    );
    expect(nextToSend({ series: 'series' }, null, content({ dates: [PAST] }), NOW)).toBeNull();
  });
});
