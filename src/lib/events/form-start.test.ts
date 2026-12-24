import { beforeEach, expect, it, vi } from 'vitest';

const event = vi.hoisted(() => vi.fn());
vi.mock('@/lib/prisma', () => ({ prisma: { event: { findFirst: event } } }));

const { lastIntraOf } = await import('./form-start');

beforeEach(() => {
  vi.clearAllMocks();
  event.mockResolvedValue({ intraAudience: 'BOTH' });
});

it('reads what this person said last time for the intra', async () => {
  expect(await lastIntraOf('alice')).toEqual({ intraAudience: 'BOTH' });
  // their own events, the latest: never what somebody else filled in
  expect(event.mock.calls[0]?.[0]).toMatchObject({
    where: { authorLogin: 'alice', intraAudience: { not: null } },
    orderBy: { createdAt: 'desc' },
  });
  // only what stays the same from one event to the next
  expect(event.mock.calls[0]?.[0].select).toEqual({
    intraOrganizerLogin: true,
    intraAudience: true,
    intraKind: true,
    intraUnsubscribeHours: true,
  });
});
