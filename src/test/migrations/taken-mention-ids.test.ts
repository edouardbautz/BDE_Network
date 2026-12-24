// @vitest-environment node
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { ADMIN_URL, createMigratedDatabase, type TestDatabase } from '../../../qa/test-database';

/**
 * One Discord or Slack id, one account (`lib/mention-ids/taken.ts`), on a real PostgreSQL: the rule is not an index, so what holds it when two people
 * answer at the same moment is the transaction of the action.
 */
const describeWithDatabase = ADMIN_URL ? describe : describe.skip;

const session = vi.hoisted(() => ({ current: null as unknown }));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('next-intl/server', () => ({ getLocale: vi.fn(async () => 'fr') }));
vi.mock('@/i18n/navigation', () => ({ getPathname: ({ href }: { href: string }) => href }));
vi.mock('@/lib/events/access', () => ({ getEventsAccess: vi.fn() }));
vi.mock('@/lib/events/export', () => ({ regenerateCalendarToken: vi.fn() }));
vi.mock('@/lib/auth/session', () => ({ getEffectiveSession: async () => session.current }));

const DISCORD = '348291047563210241';
const PEOPLE = Array.from({ length: 12 }, (_, index) => `person-${index}`);

describeWithDatabase('an id belongs to one account', () => {
  let database: TestDatabase;
  let prisma: typeof import('@/lib/prisma').prisma;
  let taken: typeof import('@/lib/mention-ids/taken');
  let actions: typeof import('@/app/[locale]/(app)/profile/actions');

  beforeAll(async () => {
    database = await createMigratedDatabase();
    process.env.DATABASE_URL = database.url;
    delete (globalThis as { prismaClient?: unknown }).prismaClient;
    vi.resetModules();
    ({ prisma } = await import('@/lib/prisma'));
    taken = await import('@/lib/mention-ids/taken');
    actions = await import('@/app/[locale]/(app)/profile/actions');
  });
  afterAll(async () => {
    await prisma?.$disconnect();
    await database?.drop();
  });
  beforeEach(async () => {
    await prisma.user.deleteMany();
    await prisma.user.createMany({
      data: PEOPLE.map((login) => ({
        id: login,
        login,
        fullName: login,
        email: `${login}@example.org`,
        campus: 'Paris',
        status: 'PENDING' as const,
      })),
    });
  });

  /** The session is read before anything is awaited in the action: each call has its own. */
  const give = (login: string, id: string) => {
    session.current = {
      user: { id: login, login, status: 'PENDING', discordUserId: null, slackUserId: null },
      requiredIds: ['discord'],
    };
    const data = new FormData();
    data.append('discordUserId', id);
    return actions.saveMentionIds({}, data);
  };

  it('is given to one of twelve people who type it at the same moment, and refused to the others', async () => {
    const answers = await Promise.all(PEOPLE.map((login) => give(login, DISCORD)));
    expect(answers.filter((answer) => answer.saved)).toHaveLength(1);
    expect(answers.filter((answer) => answer.errors?.discordUserId === 'taken')).toHaveLength(11);
    expect(await prisma.user.count({ where: { discordUserId: DISCORD } })).toBe(1);
  });

  it('waits for an answer that is being written, and then sees it', async () => {
    let written = () => {};
    let finish = () => {};
    const isWritten = new Promise<void>((resolve) => (written = resolve));
    const mayFinish = new Promise<void>((resolve) => (finish = resolve));
    const first = prisma.$transaction(async (tx) => {
      await taken.oneAnswerAtATime(tx);
      await tx.user.update({ where: { id: 'person-0' }, data: { discordUserId: DISCORD } });
      written();
      await mayFinish;
    });
    await isWritten;
    const second = give('person-1', DISCORD);
    // time enough for the second to look, were it not waiting: it would find nobody
    await new Promise((resolve) => setTimeout(resolve, 500));
    finish();
    await first;
    expect(await second).toMatchObject({ errors: { discordUserId: 'taken' } });
  });

  it('lets everybody answer at the same moment when the ids differ (the day a channel is added)', async () => {
    const answers = await Promise.all(
      PEOPLE.map((login, index) => give(login, String(BigInt(DISCORD) + BigInt(index)))),
    );
    expect(answers.every((answer) => answer.saved)).toBe(true);
  });

  it('finds the ids several accounts gave before it was refused, by platform, and only those', async () => {
    const set = (login: string, data: { discordUserId?: string; slackUserId?: string }) =>
      prisma.user.update({ where: { id: login }, data });
    expect(await taken.duplicateMentionIds()).toEqual([]);
    await set('person-1', { discordUserId: DISCORD, slackUserId: 'U04ABCD1234' });
    await set('person-2', { discordUserId: DISCORD, slackUserId: 'U04ABCD1235' });
    await set('person-3', { discordUserId: '111111111111111111' });
    const person = (login: string) => ({ login, fullName: login });
    expect(await taken.duplicateMentionIds()).toEqual([
      { platform: 'discord', people: [person('person-1'), person('person-2')] },
    ]);
  });
});
