import { describe, expect, it } from 'vitest';
import { copiedFields, dateToCopy, readableDates, sourceIdOf } from './duplicate';
import type { EventRecord } from './series';
import { endAfter } from './time';

const PARIS = 'Europe/Paris';
const first = new Date('2026-10-05T17:00:00Z');
const second = new Date('2026-10-12T17:00:00Z');

/** A weekly draft series of four dates, whose second one was renamed and confirmed alone. */
const series = {
  id: 'evt1',
  title: 'Série',
  description: 'Texte',
  location: 'Salle B',
  categoryKey: 'sport',
  status: 'DRAFT',
  startsAt: first,
  endsAt: new Date('2026-10-05T19:00:00Z'),
  repeat: { freq: 'WEEKLY', interval: 1 },
  recurrenceUntil: new Date('2026-10-26T22:00:00Z'),
  authorLogin: 'alice',
  updatedAt: first,
  confirmationNotifiedAt: null,
  assignees: [{ login: 'alice' }, { login: 'left' }],
  cancellations: [],
  occurrences: [
    {
      occurrenceStart: second,
      title: 'Date publiée',
      description: null,
      location: null,
      categoryKey: null,
      status: 'CONFIRMED',
      startsAt: null,
      endsAt: null,
      assigneesOverridden: false,
      assignees: [],
      confirmationNotifiedAt: null,
      updatedAt: first,
    },
  ],
} as unknown as EventRecord;

const everything = { includeDrafts: true };
const keyOf = (date: Date) => String(date.getTime());

describe('the dates a reader may copy', () => {
  it('are all of them for a validator and for the author, the confirmed ones for the others', () => {
    expect(readableDates(series, everything, PARIS)).toHaveLength(4);
    expect(readableDates(series, { includeDrafts: false, ownLogin: 'alice' }, PARIS)).toHaveLength(
      4,
    );
    const others = readableDates(series, { includeDrafts: false, ownLogin: 'bob' }, PARIS);
    expect(others.map((date) => date.title)).toEqual(['Date publiée']);
  });

  it('never gives the unpublished date somebody asks for: the first they may see instead', () => {
    const asked = dateToCopy(series, keyOf(first), { includeDrafts: false }, PARIS);
    expect(asked?.title).toBe('Date publiée');
  });

  it('is the date asked for, else the first, else none', () => {
    expect(dateToCopy(series, keyOf(second), everything, PARIS)?.title).toBe('Date publiée');
    expect(dateToCopy(series, [keyOf(second), 'x'], everything, PARIS)?.title).toBe('Date publiée');
    expect(dateToCopy(series, 'nonsense', everything, PARIS)?.originalStart).toEqual(first);
    expect(dateToCopy(series, undefined, everything, PARIS)?.originalStart).toEqual(first);
    const hidden = { ...series, occurrences: [] } as EventRecord;
    expect(dateToCopy(hidden, undefined, { includeDrafts: false }, PARIS)).toBeNull();
  });
});

describe('what the form starts from', () => {
  const date = () => dateToCopy(series, undefined, everything, PARIS)!;

  it('is what the event says, with no date and without who left', () => {
    expect(
      copiedFields(date(), { categoryKeys: ['soiree', 'sport'], memberLogins: ['alice', 'bob'] }),
    ).toEqual({
      title: 'Série',
      description: 'Texte',
      location: 'Salle B',
      categoryKey: 'sport',
      startsAt: '',
      endsAt: '',
      assigneeLogins: ['alice'],
    });
  });

  it('falls back on the first category when the one of the event no longer exists', () => {
    const offered = { categoryKeys: ['soiree'], memberLogins: [] };
    expect(copiedFields(date(), offered).categoryKey).toBe('soiree');
    expect(copiedFields(date(), { ...offered, categoryKeys: [] }).categoryKey).toBe('');
  });
});

describe('sourceIdOf', () => {
  it('reads an id, nothing, or something that cannot be one', () => {
    expect(sourceIdOf('cmabc123')).toBe('cmabc123');
    expect(sourceIdOf(['cmabc123', 'other'])).toBe('cmabc123');
    for (const none of [undefined, null, '']) expect(sourceIdOf(none)).toBe('');
    for (const bad of ['a b', '../x', 'x\u0000', 'a'.repeat(65), 12, "x' OR 1=1"]) {
      expect(sourceIdOf(bad)).toBeNull();
    }
  });
});

describe('endAfter', () => {
  const twoHours = 2 * 3_600_000;
  it('keeps the duration, past midnight too', () => {
    expect(endAfter('2026-11-07T23:00', twoHours, PARIS)).toBe('2026-11-08T01:00');
  });
  it('is empty while the start is not a time', () => {
    expect(endAfter('', twoHours, PARIS)).toBe('');
    expect(endAfter('2026-02-30T10:00', twoHours, PARIS)).toBe('');
  });
});
