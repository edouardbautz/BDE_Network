import { beforeEach, describe, expect, it, vi } from 'vitest';
import { staffFormPreset } from '@/lib/events/staff-form';
import { effective, memberWith } from '@/test/session-fixtures';

/**
 * A staff that receives the events by a form of its own, end to end on the in-memory database: confirming an event puts it among those to
 * send, a member says it is sent, a change asks for another sending, and whoever takes back an event that was sent is told to tell the staff.
 * Like `intra-circuit.test.ts`, which holds the staff that answers on the platform.
 */

const { afterCallbacks } = vi.hoisted(() => ({ afterCallbacks: [] as (() => unknown)[] }));

vi.mock('@/config', () => ({ getConfig: vi.fn() }));
vi.mock('@/lib/auth/session', () => ({ getEffectiveSession: vi.fn() }));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('next/server', () => ({
  after: vi.fn((callback: () => unknown) => {
    afterCallbacks.push(callback);
  }),
}));
vi.mock('@/lib/events/intra-notifications', () => ({
  announceIntraOutcomes: vi.fn(async () => undefined),
  notifyIntraAnswered: vi.fn(async () => undefined),
  notifyIntraRequested: vi.fn(async () => undefined),
}));
vi.mock('next-intl/server', () => ({ getLocale: vi.fn(async () => 'fr') }));
vi.mock('@/i18n/navigation', () => {
  const pathOf = (href: string | { pathname: string; query?: Record<string, unknown> }) =>
    typeof href === 'string'
      ? href
      : `${href.pathname}?${new URLSearchParams(
          Object.entries(href.query ?? {}).map(([key, value]) => [key, String(value)]),
        )}`;
  return {
    getPathname: ({ href }: { href: string }) => pathOf(href),
    redirect: vi.fn(({ href }: { href: string }) => {
      throw new Error(`REDIRECT:${pathOf(href)}`);
    }),
  };
});
vi.mock('@/lib/events/notifications', () => ({
  notifyEventApproved: vi.fn(),
  notifyEventConfirmed: vi.fn(),
  notifyEventProposed: vi.fn(),
  notifyEventRefused: vi.fn(),
  notifyOccurrenceConfirmed: vi.fn(),
}));
vi.mock('@/lib/prisma', async () => {
  const { createFakeEventsDb } = await import('@/test/fake-events-db');
  const db = createFakeEventsDb();
  return { prisma: db.prisma, db };
});

const { getConfig } = await import('@/config');
const { getEffectiveSession } = await import('@/lib/auth/session');
const { db } = (await import('@/lib/prisma')) as unknown as {
  db: import('@/test/fake-events-db').FakeEventsDb;
};
const { cancelOccurrence, deleteEvent, setEventStatus } = await import('./actions');
const { markIntraUpdated, markSentToStaff, publishOnIntra, refuseOnIntra, requestOnIntra } =
  await import('./intra/actions');

const WEEK = 7 * 86_400_000;
const FIRST = new Date('2099-10-05T16:00:00Z');
const SECOND = new Date(FIRST.getTime() + WEEK);

const addEvent = (over: Record<string, unknown> = {}) =>
  db.add('event', {
    id: 'evt',
    title: 'Jeux',
    description: 'Une soirée',
    location: 'Salle B',
    categoryKey: 'sport',
    status: 'DRAFT',
    startsAt: FIRST,
    endsAt: new Date(FIRST.getTime() + 2 * 3_600_000),
    repeat: null,
    recurrenceUntil: null,
    schoolYear: '2099-2100',
    authorLogin: 'alice',
    formAnswers: {
      organizer: 'alice',
      audience: 'both',
      'max-people': 60,
      'waiting-list': true,
      kind: 'meet-meet-up',
      'unsubscribe-hours': 24,
      keywords: 'bde',
    },
    ...over,
  });
const addSeries = () =>
  addEvent({ repeat: { freq: 'WEEKLY', interval: 1 }, recurrenceUntil: SECOND });

const platform = (series: 'series' | 'date' = 'series', staffDelivery = 'form') =>
  vi.mocked(getConfig).mockReturnValue({
    bde: { timezone: 'Europe/Paris' },
    modules: { enabled: ['events'] },
    events: {
      categories: [{ key: 'sport', label: 'Sport', color: '#16a34a' }],
      reminderHour: 18,
      intraPublication: true,
      staffDelivery,
      staffForm: { ...staffFormPreset('airtable'), url: 'https://airtable.com/a/b', series },
    },
  } as unknown as ReturnType<typeof getConfig>);

const signInAs = (...permissions: string[]) =>
  vi.mocked(getEffectiveSession).mockResolvedValue(effective(memberWith(permissions, 'paula')));

/** A change that did not go through the actions: the page that is open does not know it. */
const moveTo = (location: string) =>
  db.prisma.event.update({ where: { id: 'evt' }, data: { location } } as never);

const request = () => db.table('intraRequest')[0];
const hash = () => String(request()!.contentHash);
const audit = () => db.table('auditLog').map((entry) => entry.action);

beforeEach(() => {
  vi.clearAllMocks();
  afterCallbacks.length = 0;
  db.reset();
  platform();
  signInAs('events.view', 'events.propose', 'events.validate');
});

describe('sending an event to the staff by its form', () => {
  it('confirming puts it among those to send, and a member says it is sent', async () => {
    addEvent();
    await setEventStatus('evt', 'CONFIRMED');
    expect(request()).toMatchObject({ status: 'PENDING', publishedContent: null });

    expect(await markSentToStaff('evt', hash())).toEqual({ href: '/events/evt' });
    expect(request()).toMatchObject({ status: 'PUBLISHED', answeredByLogin: 'paula' });
    expect(request()!.publishedContent).toMatchObject({ title: 'Jeux' });
    expect(audit().at(-1)).toBe('intra.send');
  });

  it('writes nothing for a version the page no longer shows, nor twice', async () => {
    addEvent();
    await setEventStatus('evt', 'CONFIRMED');
    const shown = hash();
    await moveTo('Foyer');
    expect((await markSentToStaff('evt', shown)).href).toBe('/events/evt?intra=changedMeanwhile');
    expect(request()!.status).toBe('PENDING');

    await moveTo('Salle B');
    await markSentToStaff('evt', shown);
    const entries = audit().length;
    expect((await markSentToStaff('evt', shown)).href).toBe('/events/evt?intra=alreadySent');
    expect(audit()).toHaveLength(entries);
  });

  it('a request that was refused before the staff had its form is sent like another', async () => {
    addEvent({ status: 'CONFIRMED' });
    await requestOnIntra('evt', 'event');
    await db.prisma.intraRequest.update({
      where: { eventId: 'evt' },
      data: { status: 'REFUSED', refusalComment: 'Non' },
    } as never);
    expect(request()!.status).toBe('REFUSED');
    await markSentToStaff('evt', hash());
    expect(request()).toMatchObject({ status: 'PUBLISHED', refusalComment: null });
  });

  it('sends each date on its own when the staff wants a line for each', async () => {
    platform('date');
    addSeries();
    await setEventStatus('evt', 'CONFIRMED', FIRST.getTime(), 'following');
    await markSentToStaff('evt', hash(), FIRST.toISOString());
    expect(request()!.status).toBe('OUTDATED');
    await markSentToStaff('evt', hash(), SECOND.toISOString());
    expect(request()!.status).toBe('PUBLISHED');

    // a date the event does not have is not written down
    const unknown = new Date(SECOND.getTime() + WEEK).toISOString();
    expect((await markSentToStaff('evt', hash(), unknown)).href).toContain('intra=');
  });
});

describe('an event that was sent and is taken back', () => {
  const sent = async () => {
    addEvent();
    await setEventStatus('evt', 'CONFIRMED');
    await markSentToStaff('evt', hash());
  };

  it('back to draft or deleted: the person is told that the staff has to be told', async () => {
    await sent();
    expect((await setEventStatus('evt', 'DRAFT')).href).toBe('/events/evt?notice=staffToTell');
    db.reset();
    await sent();
    await expect(deleteEvent('evt')).rejects.toThrow('REDIRECT:/events?notice=staffToTell');
  });

  it('says nothing for an event the staff never received, nor when the staff answers on the platform', async () => {
    addEvent();
    await setEventStatus('evt', 'CONFIRMED');
    expect((await setEventStatus('evt', 'DRAFT')).href).toBe('/events/evt');

    db.reset();
    await sent();
    platform('series', 'platform');
    expect((await setEventStatus('evt', 'DRAFT')).href).toBe('/events/evt');
  });

  it('a date that is cancelled makes the event one to send again', async () => {
    addSeries();
    await setEventStatus('evt', 'CONFIRMED', FIRST.getTime(), 'following');
    await markSentToStaff('evt', hash());
    expect(request()!.status).toBe('PUBLISHED');
    await cancelOccurrence('evt', SECOND.getTime());
    expect(request()!.status).toBe('OUTDATED');
  });
});

describe('who may say it', () => {
  beforeEach(async () => {
    addEvent();
    await setEventStatus('evt', 'CONFIRMED');
  });

  it('those who validate events, and those who ask for publications', async () => {
    signInAs('events.view', 'events.intra_request');
    await markSentToStaff('evt', hash());
    expect(request()!.status).toBe('PUBLISHED');
  });

  it.each([
    ['the author without the right to validate', ['events.view', 'events.propose']],
    ['somebody who only follows', ['events.view', 'events.intra_view']],
    ['the staff', ['events.intra_publish']],
  ])('not %s', async (_who, permissions) => {
    signInAs(...permissions);
    await expect(markSentToStaff('evt', hash())).rejects.toThrow('Forbidden');
    expect(request()!.status).toBe('PENDING');
  });

  it('nobody answers in the place of the staff, whatever their rights', async () => {
    signInAs('events.view', 'events.validate', 'events.intra_publish', 'events.intra_request');
    await expect(publishOnIntra('evt', hash(), '')).rejects.toThrow('Forbidden');
    await expect(refuseOnIntra('evt', 'Non')).rejects.toThrow('Forbidden');
    await expect(markIntraUpdated('evt', hash())).rejects.toThrow('Forbidden');
    // and the other way round: nothing is "sent" to a staff that works on the platform
    platform('series', 'platform');
    await expect(markSentToStaff('evt', hash())).rejects.toThrow('Forbidden');
  });

  it.each([
    ['not-a-hash', null],
    ['f'.repeat(64), '2027-01-31'],
    ['f'.repeat(64), 12],
  ])('refuses what no page sends (%s, %s)', async (version, date) => {
    await expect(markSentToStaff('evt', version, date as string)).rejects.toThrow();
  });
});
