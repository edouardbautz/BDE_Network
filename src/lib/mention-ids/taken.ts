import type { Prisma } from '@/generated/prisma/client';
import { prisma } from '@/lib/prisma';
import type { MentionIds } from '@/lib/members/mention-ids';
import type { MentionPlatform } from './required';

/**
 * One id, one account. The platform cannot check that an id is the one of the person who types it, but it can refuse an id that another account
 * already gave: that other person would be mentioned in their place. The rule is held here and not by a unique index, because a platform may already
 * hold the same id twice (nothing refused it before): nobody is locked out for it, and the owners are told (`duplicateMentionIds`).
 */

const FIELD: Record<MentionPlatform, keyof MentionIds> = {
  discord: 'discordUserId',
  slack: 'slackUserId',
};

/** Any number that no other lock of the platform uses. */
const LOCK = 42_001;

/**
 * Two people giving the same id at the same moment would each find nobody. The answers wait for each other until the end of their transaction; a
 * serializable transaction would hold too, but the day a channel is added everybody answers at once, and most would be refused for nothing.
 */
export async function oneAnswerAtATime(tx: Pick<Prisma.TransactionClient, '$executeRaw'>) {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(${LOCK}::bigint)`;
}

/** The accounts, other than this one, that already gave one of these ids, by platform. A platform with no id is not asked about. */
export async function holdersOfIds(
  tx: Pick<Prisma.TransactionClient, 'user'>,
  accountId: string,
  ids: Partial<MentionIds>,
): Promise<Partial<Record<MentionPlatform, { id: string; login: string }>>> {
  const holders: Partial<Record<MentionPlatform, { id: string; login: string }>> = {};
  for (const platform of ['discord', 'slack'] as const) {
    const value = ids[FIELD[platform]];
    if (!value) continue;
    const holder = await tx.user.findFirst({
      where: { [FIELD[platform]]: value, id: { not: accountId } },
      select: { id: true, login: true },
    });
    if (holder) holders[platform] = holder;
  }
  return holders;
}

export interface DuplicateId {
  platform: MentionPlatform;
  /** Who gave the same id, by name; never the id itself. */
  people: { login: string; fullName: string }[];
}

/** The ids that several accounts gave before the platform refused it. */
export async function duplicateMentionIds(): Promise<DuplicateId[]> {
  const accounts = await prisma.user.findMany({
    where: { OR: [{ discordUserId: { not: null } }, { slackUserId: { not: null } }] },
    select: { login: true, fullName: true, discordUserId: true, slackUserId: true },
    orderBy: { login: 'asc' },
  });
  return (['discord', 'slack'] as const).flatMap((platform) => {
    const byId = new Map<string, DuplicateId['people']>();
    for (const account of accounts) {
      const id = account[FIELD[platform]];
      if (!id) continue;
      byId.set(id, [...(byId.get(id) ?? []), { login: account.login, fullName: account.fullName }]);
    }
    return [...byId.values()]
      .filter((people) => people.length > 1)
      .map((people) => ({ platform, people }));
  });
}
