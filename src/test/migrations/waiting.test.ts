// @vitest-environment node
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { ADMIN_URL, createMigratedDatabase, type TestDatabase } from '../../../qa/test-database';

/** The counters of the menu are one statement written by hand (`lib/home/waiting.ts`): what it counts, on a real PostgreSQL. */
const describeWithDatabase = ADMIN_URL ? describe : describe.skip;

describeWithDatabase('what waits for an answer', () => {
  let database: TestDatabase;
  let waitingFor: typeof import('@/lib/home/waiting').waitingFor;
  let prisma: typeof import('@/lib/prisma').prisma;

  beforeAll(async () => {
    database = await createMigratedDatabase();
    process.env.DATABASE_URL = database.url;
    delete (globalThis as { prismaClient?: unknown }).prismaClient;
    vi.resetModules();
    ({ prisma } = await import('@/lib/prisma'));
    ({ waitingFor } = await import('@/lib/home/waiting'));
  });
  afterAll(async () => {
    await prisma?.$disconnect();
    await database?.drop();
  });

  it('is nothing on an empty platform', async () => {
    expect(await waitingFor(true, true, true)).toEqual({
      proposals: { count: 0, oldest: null },
      requests: 0,
      intra: 0,
    });
  });

  it('counts the proposals, the requests for access and what the staff has to do, and nothing else', async () => {
    const event = {
      startsAt: new Date(),
      endsAt: new Date(),
      categoryKey: 'x',
      schoolYear: '2026-2027',
      authorLogin: 'a',
    };
    const oldest = new Date('2026-10-01T10:00:00.250Z');
    await prisma.event.createMany({
      data: [
        {
          ...event,
          id: 'e1',
          title: '1',
          status: 'PROPOSED',
          proposedAt: new Date('2026-10-02T10:00:00Z'),
        },
        { ...event, id: 'e2', title: '2', status: 'PROPOSED', proposedAt: oldest },
        // answered since: it was proposed earlier, and it does not wait any more
        {
          ...event,
          id: 'e3',
          title: '3',
          status: 'CONFIRMED',
          proposedAt: new Date('2026-09-01T10:00:00Z'),
        },
        { ...event, id: 'e4', title: '4', status: 'DRAFT' },
      ],
    });
    const person = { fullName: 'P', email: 'p@example.fr', campus: 'Nice' };
    await prisma.user.createMany({
      data: [
        { ...person, login: 'p1', status: 'PENDING' },
        { ...person, login: 'p2', status: 'PENDING' },
        { ...person, login: 'p3', status: 'PENDING' },
        { ...person, login: 'o1', status: 'OWNER' },
      ],
    });
    const request = { contentHash: 'a'.repeat(64), requestedByLogin: 'a' };
    const answered = {
      publishedContent: {},
      publishedAt: new Date(),
      answeredAt: new Date(),
      answeredByLogin: 's',
    };
    await prisma.intraRequest.createMany({
      data: [
        { ...request, eventId: 'e1', status: 'PENDING' },
        { ...request, ...answered, eventId: 'e2', status: 'OUTDATED' },
        { ...request, ...answered, eventId: 'e3', status: 'PUBLISHED' },
      ],
    });
    expect(await waitingFor(true, true, true)).toEqual({
      proposals: { count: 2, oldest },
      requests: 3,
      intra: 2,
    });
    expect(await waitingFor(false, true, false)).toEqual({
      proposals: null,
      requests: 3,
      intra: null,
    });
  });
});
