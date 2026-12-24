import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * What the queries ask the database, since the draft rules depend on it: a reader who cannot see drafts must not be
 * handed a draft event, but must get a draft event's dates that were confirmed on their own. (expandEvents decides
 * again, date by date, which is tested with the feeds.)
 */

vi.mock('@/config', () => ({ getConfig: vi.fn(() => ({ bde: { timezone: 'Europe/Paris' } })) }));
vi.mock('@/lib/prisma', () => ({
  prisma: {
    event: { findMany: vi.fn(), findUnique: vi.fn(), aggregate: vi.fn() },
    user: { findMany: vi.fn() },
  },
}));

const { prisma } = await import('@/lib/prisma');
const { getFilterOptions, getVisibleEvent, listOccurrences } = await import('./queries');

const RANGE = { from: new Date('2026-10-01T00:00:00Z'), to: new Date('2026-11-01T00:00:00Z') };
const CONFIRMED_ALONE = { occurrences: { some: { status: 'CONFIRMED' } } };

const whereOf = (call: number) =>
  JSON.stringify(vi.mocked(prisma.event.findMany).mock.calls[call]?.[0]?.where);

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(prisma.event.findMany).mockResolvedValue([]);
  vi.mocked(prisma.user.findMany).mockResolvedValue([]);
});

describe('listOccurrences', () => {
  it('asks a reader who cannot see drafts only for confirmed events and events with a date confirmed alone', async () => {
    await listOccurrences({ range: RANGE, includeDrafts: false });

    expect(whereOf(0)).toContain(
      JSON.stringify({ OR: [{ status: 'CONFIRMED' }, CONFIRMED_ALONE] }),
    );
  });

  it('also asks somebody who only proposes for their own events, whatever their status', async () => {
    await listOccurrences({ range: RANGE, includeDrafts: false, ownLogin: 'dave' });

    expect(whereOf(0)).toContain(
      JSON.stringify({
        OR: [{ OR: [{ status: 'CONFIRMED' }, CONFIRMED_ALONE] }, { authorLogin: 'dave' }],
      }),
    );
  });

  it('asks nobody but a proposer for the events of an author', async () => {
    await listOccurrences({ range: RANGE, includeDrafts: false });
    expect(whereOf(0)).not.toContain('authorLogin');

    vi.clearAllMocks();
    vi.mocked(prisma.event.findMany).mockResolvedValue([]);
    await listOccurrences({ range: RANGE, includeDrafts: true, ownLogin: 'dave' });
    expect(whereOf(0)).not.toContain('authorLogin');
  });

  it('puts no such condition for somebody who manages the events', async () => {
    await listOccurrences({ range: RANGE, includeDrafts: true });

    expect(whereOf(0)).not.toContain('"status":"CONFIRMED"');
  });

  it('asks for an event that does not repeat by its own dates, and for a series by its end', async () => {
    await listOccurrences({ range: RANGE, includeDrafts: true });

    // no rule, no end: the dates of the event itself
    expect(whereOf(0)).toContain(
      JSON.stringify({
        recurrenceUntil: null,
        startsAt: { lt: RANGE.to },
        endsAt: { gt: RANGE.from },
      }),
    );
    // a series still running in the window (a day of margin: a date can end after the day the series ends)
    expect(whereOf(0)).toContain(
      JSON.stringify({
        startsAt: { lt: RANGE.to },
        recurrenceUntil: { gte: new Date(RANGE.from.getTime() - 86_400_000) },
      }),
    );
  });

  it('also fetches the events that have a date moved into the window', async () => {
    await listOccurrences({ range: RANGE, includeDrafts: true });

    expect(whereOf(0)).toContain('"occurrences":{"some":{"startsAt":{"lt":');
  });

  it('reads the dates that have values of their own along with the events', async () => {
    await listOccurrences({ range: RANGE, includeDrafts: true });

    const { include } = vi.mocked(prisma.event.findMany).mock.calls[0]![0]!;
    expect(include).toHaveProperty('occurrences');
    expect(include).toHaveProperty('cancellations');
  });

  it('keeps the events whose category or members can match, since a date can have its own', async () => {
    await listOccurrences({
      range: RANGE,
      includeDrafts: true,
      filters: { categoryKey: 'sport', assigneeLogin: 'alice' },
    });

    const where = whereOf(0);
    expect(where).toContain('"categoryKey":"sport"');
    expect(where).toContain('"occurrences":{"some":{"categoryKey":"sport"}}');
    expect(where).toContain('"login":"alice"');
  });
});

describe('getVisibleEvent', () => {
  const event = (
    status: 'DRAFT' | 'PROPOSED' | 'CONFIRMED',
    own: { status: 'DRAFT' | 'PROPOSED' | 'CONFIRMED' | null }[] = [],
    authorLogin = 'pol',
  ) => ({ id: 'evt1', status, authorLogin, occurrences: own }) as never;

  it('is null for an event that does not exist', async () => {
    vi.mocked(prisma.event.findUnique).mockResolvedValue(null);
    expect(await getVisibleEvent('evt1', { includeDrafts: true })).toBeNull();
  });

  it('is null for a draft, for a reader who cannot see drafts: as if it did not exist', async () => {
    vi.mocked(prisma.event.findUnique).mockResolvedValue(event('DRAFT'));
    expect(await getVisibleEvent('evt1', { includeDrafts: false })).toBeNull();
    // A date back to draft or a date with other values of its own does not make it visible.
    vi.mocked(prisma.event.findUnique).mockResolvedValue(
      event('DRAFT', [{ status: 'DRAFT' }, { status: null }]),
    );
    expect(await getVisibleEvent('evt1', { includeDrafts: false })).toBeNull();
  });

  it('is the event for a draft that has a date confirmed on its own (the page shows that date only)', async () => {
    vi.mocked(prisma.event.findUnique).mockResolvedValue(event('DRAFT', [{ status: 'CONFIRMED' }]));
    expect(await getVisibleEvent('evt1', { includeDrafts: false })).toMatchObject({ id: 'evt1' });
  });

  it('is the event, drafts and proposals included, for a validator; and a confirmed event for everybody', async () => {
    vi.mocked(prisma.event.findUnique).mockResolvedValue(event('DRAFT'));
    expect(await getVisibleEvent('evt1', { includeDrafts: true })).toMatchObject({ id: 'evt1' });
    vi.mocked(prisma.event.findUnique).mockResolvedValue(event('PROPOSED'));
    expect(await getVisibleEvent('evt1', { includeDrafts: true })).toMatchObject({ id: 'evt1' });
    vi.mocked(prisma.event.findUnique).mockResolvedValue(event('CONFIRMED'));
    expect(await getVisibleEvent('evt1', { includeDrafts: false })).toMatchObject({ id: 'evt1' });
  });

  it('is null for a proposal, for a reader who cannot see what is not published', async () => {
    vi.mocked(prisma.event.findUnique).mockResolvedValue(event('PROPOSED'));
    expect(await getVisibleEvent('evt1', { includeDrafts: false })).toBeNull();
  });

  it('is the event, whatever its status, for its own author who only proposes', async () => {
    const viewer = { includeDrafts: false, ownLogin: 'pol' };
    for (const status of ['DRAFT', 'PROPOSED', 'CONFIRMED'] as const) {
      vi.mocked(prisma.event.findUnique).mockResolvedValue(event(status));
      expect(await getVisibleEvent('evt1', viewer)).toMatchObject({ id: 'evt1' });
    }
  });

  it("is null for somebody else's draft or proposal, for a proposer", async () => {
    const viewer = { includeDrafts: false, ownLogin: 'other' };
    vi.mocked(prisma.event.findUnique).mockResolvedValue(event('DRAFT'));
    expect(await getVisibleEvent('evt1', viewer)).toBeNull();
    vi.mocked(prisma.event.findUnique).mockResolvedValue(event('PROPOSED'));
    expect(await getVisibleEvent('evt1', viewer)).toBeNull();
    vi.mocked(prisma.event.findUnique).mockResolvedValue(event('CONFIRMED'));
    expect(await getVisibleEvent('evt1', viewer)).toMatchObject({ id: 'evt1' });
  });
});

describe('getFilterOptions', () => {
  it('offers a reader who cannot see drafts the school years of what they can see', async () => {
    await getFilterOptions({ includeDrafts: false });
    expect(whereOf(0)).toBe(JSON.stringify({ OR: [{ status: 'CONFIRMED' }, CONFIRMED_ALONE] }));

    vi.clearAllMocks();
    vi.mocked(prisma.event.findMany).mockResolvedValue([]);
    vi.mocked(prisma.user.findMany).mockResolvedValue([]);
    await getFilterOptions({ includeDrafts: true });
    expect(whereOf(0)).toBe('{}');

    vi.clearAllMocks();
    vi.mocked(prisma.event.findMany).mockResolvedValue([]);
    vi.mocked(prisma.user.findMany).mockResolvedValue([]);
    await getFilterOptions({ includeDrafts: false, ownLogin: 'dave' });
    expect(whereOf(0)).toContain('"authorLogin":"dave"');
  });
});

describe('the proposals waiting for a validator', () => {
  it('are the events whose own status is PROPOSED, the oldest first', async () => {
    const { listProposals } = await import('./queries');
    await listProposals();

    const call = vi.mocked(prisma.event.findMany).mock.calls[0]?.[0];
    expect(call?.where).toEqual({ status: 'PROPOSED' });
    expect(call?.orderBy).toEqual([{ proposedAt: 'asc' }, { startsAt: 'asc' }]);
    // the author's name is shown in the list
    expect(JSON.stringify(call?.include)).toContain('"author":{"select":{"fullName":true}}');
  });

  it('are counted for the menu by the same rule', async () => {
    const { waitingProposals } = await import('./queries');
    const oldest = new Date('2026-10-01T10:00:00Z');
    vi.mocked(prisma.event.aggregate).mockResolvedValue({
      _count: 3,
      _min: { proposedAt: oldest },
    } as never);
    expect(await waitingProposals()).toEqual({ count: 3, oldest });
    expect(vi.mocked(prisma.event.aggregate).mock.calls[0]?.[0]?.where).toEqual({
      status: 'PROPOSED',
    });
  });
});

describe('the proposals of one person', () => {
  const event = (id: string, own: Record<string, unknown>) => ({
    id,
    title: id,
    status: 'PROPOSED',
    startsAt: new Date('2026-11-05T18:00:00Z'),
    endsAt: new Date('2026-11-05T20:00:00Z'),
    repeat: null,
    recurrenceUntil: null,
    assignees: [],
    cancellations: [],
    occurrences: [],
    proposedAt: new Date('2026-10-20T10:00:00Z'),
    refusalComment: null,
    refusedByLogin: null,
    ...own,
  });
  const now = new Date('2026-10-22T10:00:00Z');

  it('are theirs only, and say what to correct first, then what waits, then what was approved', async () => {
    const { listOwnProposals } = await import('./queries');
    vi.mocked(prisma.event.findMany).mockResolvedValue([
      event('approved', { status: 'CONFIRMED' }),
      event('waiting', {}),
      event('refused', { status: 'DRAFT', refusalComment: 'No room', refusedByLogin: 'bob' }),
    ] as never);
    const own = await listOwnProposals('dave', now);
    expect(own.map((one) => [one.id, one.state])).toEqual([
      ['refused', 'refused'],
      ['waiting', 'waiting'],
      ['approved', 'approved'],
    ]);
    expect(own[0]).toMatchObject({ refusalComment: 'No room', refusedByLogin: 'bob' });

    const where = vi.mocked(prisma.event.findMany).mock.calls[0]?.[0]?.where;
    expect(where?.authorLogin).toBe('dave');
    // a draft that was never refused is not a proposal, nor is an event that is over
    expect(JSON.stringify(where)).toContain('{"status":"DRAFT","refusedAt":{"not":null}}');
    expect(JSON.stringify(where)).toContain('{"endsAt":{"gte":');
  });

  it('show the next date of a series, not the first one, long past', async () => {
    const { listOwnProposals } = await import('./queries');
    vi.mocked(prisma.event.findMany).mockResolvedValue([
      event('weekly', {
        status: 'CONFIRMED',
        startsAt: new Date('2026-10-01T18:00:00Z'),
        endsAt: new Date('2026-10-01T20:00:00Z'),
        repeat: { freq: 'WEEKLY', interval: 1 },
        recurrenceUntil: new Date('2026-12-31T20:00:00Z'),
      }),
    ] as never);
    const [weekly] = await listOwnProposals('dave', now);
    expect(weekly?.start?.toISOString()).toBe('2026-10-22T18:00:00.000Z');
  });

  it('are cut at five, whatever the number of approved ones', async () => {
    const { listOwnProposals } = await import('./queries');
    vi.mocked(prisma.event.findMany).mockResolvedValue([
      ...Array.from({ length: 8 }, (_, index) => event(`a${index}`, { status: 'CONFIRMED' })),
      event('waiting', {}),
    ] as never);
    const own = await listOwnProposals('dave', now);
    expect(own).toHaveLength(5);
    expect(own[0]?.id).toBe('waiting');
  });
});

describe('the members who can be put in charge', () => {
  it('are the approved accounts, by name, as login and name', async () => {
    const { listAssignableMembers } = await import('./queries');
    vi.mocked(prisma.user.findMany).mockResolvedValue([
      { login: 'alice', fullName: 'Alice A' },
      { login: 'bob', fullName: 'Bob B' },
    ] as never);

    expect(await listAssignableMembers()).toEqual([
      { login: 'alice', name: 'Alice A' },
      { login: 'bob', name: 'Bob B' },
    ]);
    const call = vi.mocked(prisma.user.findMany).mock.calls[0]?.[0];
    // an allow-list: somebody who waits for approval is never offered
    expect(Object.keys(call?.where ?? {})).toEqual(['status']);
    expect(new Set((call?.where as { status: { in: string[] } }).status.in)).toEqual(
      new Set(['OWNER', 'MEMBER']),
    );
    expect(call?.orderBy).toEqual({ fullName: 'asc' });
  });
});

describe('the next dates', () => {
  it('look 800 days ahead, keep the first ones asked for, and respect who may see drafts', async () => {
    const { listUpcomingOccurrences } = await import('./queries');
    const now = new Date('2026-10-16T12:00:00Z');
    vi.mocked(prisma.event.findMany).mockResolvedValue([]);

    const dates = await listUpcomingOccurrences({
      now,
      limit: 3,
      includeDrafts: false,
      ownLogin: 'dave',
    });

    expect(dates).toEqual([]);
    const where = JSON.stringify(vi.mocked(prisma.event.findMany).mock.calls[0]?.[0]?.where);
    expect(where).toContain(new Date(now.getTime() + 800 * 86_400_000).toISOString());
    expect(where).toContain('"authorLogin":"dave"');
  });
});
