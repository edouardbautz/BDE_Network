// @vitest-environment node
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { ADMIN_URL, createMigratedDatabase, type TestDatabase } from '../../../qa/test-database';

/** The events an answer names somebody in are found by a statement written by hand (`lib/events/events-naming.ts`): held on a real PostgreSQL. */
const describeWithDatabase = ADMIN_URL ? describe : describe.skip;

describeWithDatabase('the events that name a person to the staff', () => {
  let database: TestDatabase;
  let eventsNaming: typeof import('@/lib/events/events-naming').eventsNaming;
  let prisma: typeof import('@/lib/prisma').prisma;

  beforeAll(async () => {
    database = await createMigratedDatabase();
    process.env.DATABASE_URL = database.url;
    delete (globalThis as { prismaClient?: unknown }).prismaClient;
    vi.resetModules();
    ({ prisma } = await import('@/lib/prisma'));
    ({ eventsNaming } = await import('@/lib/events/events-naming'));
    const event = {
      endsAt: new Date('2027-03-01T20:00:00Z'),
      categoryKey: 'x',
      schoolYear: '2026-2027',
      authorLogin: 'someone',
    };
    const on = (day: number) => ({ ...event, startsAt: new Date(Date.UTC(2027, 1, day)) });
    await prisma.event.createMany({
      data: [
        { ...on(1), title: 'organizer', formAnswers: { organizer: 'alice', 'max-people': 3 } },
        { ...on(2), title: 'another field', formAnswers: { referent: 'alice', loud: true } },
        { ...on(3), title: 'somebody else', formAnswers: { organizer: 'alice2', words: ['a'] } },
        { ...on(4), title: 'in a sentence', formAnswers: { note: 'ask alice' } },
        { ...on(5), title: 'nothing' },
      ],
    });
  });
  afterAll(async () => {
    await prisma?.$disconnect();
    await database?.drop();
  });

  it('are found whatever the field is called, the latest first, and no other', async () => {
    expect((await eventsNaming('alice')).map(({ title }) => title)).toEqual([
      'another field',
      'organizer',
    ]);
    expect(await eventsNaming('bob')).toEqual([]);
  });

  it('never read the login as part of the statement, and find nobody without one', async () => {
    for (const login of ['', `alice' OR '1'='1`, '$.*', `" || @ != "x`]) {
      expect(await eventsNaming(login)).toEqual([]);
    }
  });
});
