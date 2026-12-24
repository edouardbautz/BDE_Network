import { beforeEach, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ account: vi.fn(), event: vi.fn() }));
vi.mock('@/lib/prisma', () => ({
  prisma: { user: { findUnique: mocks.account }, event: { findFirst: mocks.event } },
}));

const { formStartOf } = await import('./form-start');
const user = { id: 'u1', login: 'alice' };

beforeEach(() => {
  vi.clearAllMocks();
  mocks.account.mockResolvedValue({ eventFormShowAll: true });
  mocks.event.mockResolvedValue({ intraAudience: 'BOTH' });
});

it('reads the choice of the account, and what this person said last time for the intra', async () => {
  expect(await formStartOf(user, true)).toEqual({
    showAll: true,
    lastIntra: { intraAudience: 'BOTH' },
  });
  expect(mocks.account.mock.calls[0]?.[0].where).toEqual({ id: 'u1' });
  // their own events, the latest: never what somebody else filled in
  expect(mocks.event.mock.calls[0]?.[0]).toMatchObject({
    where: { authorLogin: 'alice', intraAudience: { not: null } },
    orderBy: { createdAt: 'desc' },
  });
  // only what stays the same from one event to the next
  expect(mocks.event.mock.calls[0]?.[0].select).toEqual({
    intraOrganizerLogin: true,
    intraAudience: true,
    intraKind: true,
    intraUnsubscribeHours: true,
  });
});

it('does not look for it while the platform does not publish on the intra', async () => {
  expect(await formStartOf(user, false)).toEqual({ showAll: true, lastIntra: null });
  expect(mocks.event).not.toHaveBeenCalled();
});

it('is in steps for an account that never chose', async () => {
  mocks.account.mockResolvedValue(null);
  expect((await formStartOf(user, false)).showAll).toBe(false);
});
