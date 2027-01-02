import { beforeEach, expect, it, vi } from 'vitest';
import { Prisma } from '@/generated/prisma/client';

const event = vi.hoisted(() => vi.fn());
vi.mock('@/lib/prisma', () => ({ prisma: { event: { findFirst: event } } }));

const { lastAnswersOf } = await import('./form-start');

beforeEach(() => {
  vi.clearAllMocks();
  event.mockResolvedValue({ formAnswers: { audience: 'both' } });
});

it('reads what this person said last time for the staff', async () => {
  expect(await lastAnswersOf('alice')).toEqual({ formAnswers: { audience: 'both' } });
  // their own events, the latest: never what somebody else filled in
  expect(event.mock.calls[0]?.[0]).toMatchObject({
    where: { authorLogin: 'alice', formAnswers: { not: Prisma.DbNull } },
    orderBy: { createdAt: 'desc' },
  });
  expect(event.mock.calls[0]?.[0].select).toEqual({ formAnswers: true });
});
