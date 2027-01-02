// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { IntraContent } from './intra-request';
import { staffFormPreset } from './staff-form';
import { airtableTemplate } from './staff-template-default';

/**
 * The reminder of an event that was not sent by the staff's form: when it goes, once for each date, and to whom. The message itself is held by
 * `golden-intra.test.ts` and `intra-notifications.test.ts`.
 */

const mocks = vi.hoisted(() => ({
  config: {} as Record<string, unknown>,
  requests: [] as Record<string, unknown>[],
  notify: vi.fn(async () => undefined),
  holders: vi.fn(),
  beforeClaim: undefined as (() => void) | undefined,
}));

vi.mock('@/config', () => ({ getConfig: () => mocks.config }));
vi.mock('./intra-notifications', () => ({ notifyStaffFormForgotten: mocks.notify }));
vi.mock('@/lib/notifications/recipients', () => ({ emailsOfHolders: mocks.holders }));
vi.mock('@/lib/prisma', () => ({
  prisma: {
    intraRequest: {
      // the filter of the status and of what is over is the database's: what is given here passed it
      findMany: async () => mocks.requests.filter((row) => row.status !== 'PUBLISHED'),
      updateMany: async ({
        where,
        data,
      }: {
        where: Record<string, unknown>;
        data: Record<string, unknown>;
      }) => {
        mocks.beforeClaim?.();
        const row = mocks.requests.find((one) => one.id === where.id)!;
        const wanted = where.status;
        const inState =
          typeof wanted === 'string' ? row.status === wanted : row.status !== 'PUBLISHED';
        const start = (data as { remindedFor?: Date }).remindedFor;
        const conditions = (where.OR ?? []) as { remindedFor: null | { lt?: Date; not?: Date } }[];
        const last = row.remindedFor as Date | null;
        const free =
          !start ||
          conditions.some(({ remindedFor: wantedLast }) =>
            wantedLast === null || last === null
              ? wantedLast === last
              : wantedLast.lt
                ? last < wantedLast.lt
                : last.getTime() !== wantedLast.not?.getTime(),
          );
        if (!inState || !free) return { count: 0 };
        Object.assign(row, data);
        return { count: 1 };
      },
    },
  },
}));

const { runStaffFormTick } = await import('./staff-form-reminders');

const START = new Date('2027-02-10T17:00:00Z');
const DAY = 86_400_000;
const daysBefore = (days: number) => new Date(START.getTime() - days * DAY);

const event = (over: Record<string, unknown> = {}) => ({
  id: 'evt',
  title: 'Jeux',
  description: 'Une soirée',
  location: 'Salle B',
  status: 'CONFIRMED',
  startsAt: START,
  endsAt: new Date(START.getTime() + 2 * 3_600_000),
  repeat: null,
  recurrenceUntil: null,
  authorLogin: 'alice',
  assignees: [],
  cancellations: [],
  occurrences: [],
  formAnswers: {
    organizer: 'alice',
    audience: 'both',
    'max-people': 30,
    'waiting-list': false,
    kind: 'association',
    'unsubscribe-hours': 0,
    keywords: 'jeux',
  },
  ...over,
});
/** Three weeks running, from the same date. */
const series = () =>
  event({
    repeat: { freq: 'WEEKLY', interval: 1 },
    recurrenceUntil: new Date(START.getTime() + 14 * DAY),
  });

const request = (over: Record<string, unknown> = {}) => ({
  id: 'req',
  status: 'PENDING',
  contentHash: 'h',
  publishedContent: null,
  remindedFor: null,
  updatedAt: new Date('2027-01-01T00:00:00Z'),
  event: event(),
  ...over,
});

const platform = (form: object = {}, events: object = {}) => {
  mocks.config = {
    bde: { timezone: 'Europe/Paris', defaultLocale: 'fr' },
    modules: { enabled: ['events'] },
    notifications: { intraReminder: ['email'] },
    events: {
      categories: [],
      intraPublication: true,
      form: airtableTemplate('fr'),
      staffDelivery: 'form',
      staffForm: { ...staffFormPreset('airtable'), url: 'https://airtable.com/a/b', ...form },
      ...events,
    },
  };
};

beforeEach(() => {
  vi.clearAllMocks();
  mocks.beforeClaim = undefined;
  mocks.requests = [request()];
  mocks.holders.mockImplementation(async (right: string) =>
    right === 'events.validate' ? ['v@x.fr', 'both@x.fr'] : ['both@x.fr', 'r@x.fr'],
  );
  platform();
});

describe('the reminder of an event the staff has not received', () => {
  it('goes the asked number of days before, once, to everybody who may send it and once each', async () => {
    expect(await runStaffFormTick(daysBefore(7.01))).toEqual({ claimed: 0 });
    expect(await runStaffFormTick(daysBefore(7))).toEqual({ claimed: 1 });
    expect(await runStaffFormTick(daysBefore(6))).toEqual({ claimed: 0 });
    expect(mocks.notify).toHaveBeenCalledTimes(1);
    const [told, missing, emails] = mocks.notify.mock.calls[0] as unknown as [
      { id: string },
      { date: { start: string }; sent: IntraContent | null },
      string[],
    ];
    expect(told.id).toBe('evt');
    expect(missing.date.start).toBe(START.toISOString());
    expect(missing.sent).toBeNull();
    expect(emails).toEqual(['v@x.fr', 'both@x.fr', 'r@x.fr']);
  });

  it('leaves alone somebody who has just confirmed or changed the event', async () => {
    mocks.requests = [request({ updatedAt: daysBefore(5) })];
    await runStaffFormTick(daysBefore(4.5));
    expect(mocks.notify).not.toHaveBeenCalled();
    await runStaffFormTick(daysBefore(4));
    expect(mocks.notify).toHaveBeenCalledTimes(1);
  });

  it('goes again for an event moved to an earlier day: the staff has nothing, or the wrong day', async () => {
    await runStaffFormTick(daysBefore(7));
    const earlier = daysBefore(3);
    Object.assign(mocks.requests[0]!, {
      updatedAt: daysBefore(6),
      event: event({ startsAt: earlier, endsAt: new Date(earlier.getTime() + 2 * 3_600_000) }),
    });
    expect(await runStaffFormTick(daysBefore(5))).toEqual({ claimed: 1 });
    expect(await runStaffFormTick(daysBefore(4))).toEqual({ claimed: 0 });
  });

  it('waits an hour only when the event starts within a day', async () => {
    mocks.requests = [request({ updatedAt: daysBefore(0.5) })];
    await runStaffFormTick(new Date(daysBefore(0.5).getTime() + 30 * 60_000));
    expect(mocks.notify).not.toHaveBeenCalled();
    await runStaffFormTick(new Date(daysBefore(0.5).getTime() + 61 * 60_000));
    expect(mocks.notify).toHaveBeenCalledTimes(1);
  });

  it('never goes once the event has started', async () => {
    await runStaffFormTick(new Date(START.getTime() + 60_000));
    expect(mocks.notify).not.toHaveBeenCalled();
  });

  it('sends one message when two loops look at the same moment', async () => {
    await Promise.all([runStaffFormTick(daysBefore(3)), runStaffFormTick(daysBefore(3))]);
    expect(mocks.notify).toHaveBeenCalledTimes(1);
  });

  it('says nothing of an event that was sent while the loop was looking', async () => {
    mocks.beforeClaim = () => {
      mocks.requests[0]!.status = 'PUBLISHED';
    };
    await runStaffFormTick(daysBefore(3));
    expect(mocks.notify).not.toHaveBeenCalled();
  });

  it.each([
    ['the reminder is off', { reminderDays: 0 }, {}],
    ['the staff answers on the platform', {}, { staffDelivery: 'platform' }],
    ['the platform does not publish on the intra', {}, { intraPublication: false }],
  ])('does nothing when %s', async (_why, form, events) => {
    platform(form, events);
    await runStaffFormTick(daysBefore(3));
    expect(mocks.notify).not.toHaveBeenCalled();
  });
});

describe('an event that repeats', () => {
  it('is reminded of for each date when each has its own sending', async () => {
    platform({ series: 'date' });
    mocks.requests = [request({ event: series() })];
    await runStaffFormTick(daysBefore(6));
    await runStaffFormTick(daysBefore(5));
    await runStaffFormTick(new Date(START.getTime() + DAY));
    await runStaffFormTick(new Date(START.getTime() + 2 * DAY));
    const starts = (
      mocks.notify.mock.calls as unknown as [unknown, { date: { start: string } }][]
    ).map(([, missing]) => missing.date.start);
    expect(starts).toEqual([
      START.toISOString(),
      new Date(START.getTime() + 7 * DAY).toISOString(),
    ]);
  });

  it('has nothing left to send once the dates it missed are over: the request says so', async () => {
    const event = series();
    const { intraReadiness } = await import('./intra-request');
    const { staffContext } = await import('./intra-config');
    platform({ series: 'date' });
    const readiness = intraReadiness(event as never, staffContext());
    if (!readiness.ok) throw new Error('not ready');
    const { content } = readiness;
    mocks.requests = [
      request({
        event,
        status: 'OUTDATED',
        publishedContent: { ...content, dates: content.dates.slice(1) },
      }),
    ];
    await runStaffFormTick(daysBefore(8));
    expect(mocks.requests[0]!.status).toBe('OUTDATED');
    await runStaffFormTick(new Date(START.getTime() + DAY));
    expect(mocks.requests[0]!.status).toBe('PUBLISHED');
    expect(mocks.notify).not.toHaveBeenCalled();
  });
});
