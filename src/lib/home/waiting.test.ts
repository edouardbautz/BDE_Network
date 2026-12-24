import { expect, it, vi } from 'vitest';

const queryRaw = vi.hoisted(() => vi.fn());
vi.mock('@/lib/prisma', () => ({ prisma: { $queryRaw: queryRaw } }));

const { waitingFor } = await import('./waiting');

// What the statement counts is held on a real PostgreSQL (src/test/migrations/waiting.test.ts).
it('asks nothing of the database for somebody who answers nothing', async () => {
  expect(await waitingFor(false, false, false)).toEqual({
    proposals: null,
    requests: null,
    intra: null,
  });
  expect(queryRaw).not.toHaveBeenCalled();
});

it('tells only what the person answers, whatever the database says', async () => {
  queryRaw.mockResolvedValue([{ proposals: 3, oldest: 1760000000.5, requests: 2, intra: 4 }]);
  expect(await waitingFor(true, false, false)).toEqual({
    proposals: { count: 3, oldest: new Date(1760000000500) },
    requests: null,
    intra: null,
  });
  expect(await waitingFor(false, true, true)).toEqual({ proposals: null, requests: 2, intra: 4 });
});
