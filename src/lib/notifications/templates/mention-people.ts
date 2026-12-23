import type { Prisma } from '@/generated/prisma/client';
import { APPROVED_STATUSES, MEMBERS_MANAGE } from '@/lib/permissions';
import { EVENTS_VALIDATE } from '@/lib/events/access';
import { staffAudience } from '@/lib/events/intra-audience';
import { holdersOf } from '@/lib/notifications/recipients';
import { prisma } from '@/lib/prisma';
import type { MentionGroup } from './mention-groups';
import type { MentionIds, MentionPeople } from './mentions';

/** What is known of the thing a notification is about: the logins two of the groups stand for. */
export interface TemplateSubject {
  /** Who wrote the event. */
  author?: string;
  /** The members in charge of the date the message is about. */
  assignees?: readonly string[];
}

const select = { discordUserId: true, slackUserId: true } as const;

/** By login, among the accounts that still belong to the BDE; no login is nobody. */
const byLogin = (logins: readonly string[]): Prisma.UserWhereInput | null =>
  logins.length > 0
    ? {
        status: { in: [...APPROVED_STATUSES] },
        login: { in: [...logins] },
      }
    : null;

/** The accounts each group stands for. The staff is not here: it has its own rule (`staffAudience`). */
const ACCOUNTS: Record<
  Exclude<MentionGroup, 'staff'>,
  (subject: TemplateSubject) => Prisma.UserWhereInput | null
> = {
  assignees: (subject) => byLogin(subject.assignees ?? []),
  author: (subject) => byLogin(subject.author ? [subject.author] : []),
  validators: () => holdersOf(EVENTS_VALIDATE),
  managers: () => holdersOf(MEMBERS_MANAGE),
  owners: () => ({ status: 'OWNER' }),
};

async function idsOf(group: MentionGroup, subject: TemplateSubject): Promise<MentionIds> {
  if (group === 'staff') {
    const audience = await staffAudience();
    return { discord: audience.discordIds, slack: audience.slackIds };
  }
  const where = ACCOUNTS[group](subject);
  if (!where) return { discord: [], slack: [] };

  const people = await prisma.user.findMany({ where, select, orderBy: { login: 'asc' } });
  return {
    discord: people.flatMap((person) => person.discordUserId ?? []),
    slack: people.flatMap((person) => person.slackUserId ?? []),
  };
}

/**
 * The people each of these groups stands for right now, by the ids they gave on their profile. A group that cannot be read mentions
 * nobody and the message is sent all the same: nobody is ever pinged by default.
 */
export async function peopleOf(
  groups: Iterable<MentionGroup>,
  subject: TemplateSubject,
): Promise<MentionPeople> {
  const people: Partial<Record<MentionGroup, MentionIds>> = {};
  await Promise.all(
    [...new Set(groups)].map(async (group) => {
      try {
        people[group] = await idsOf(group, subject);
      } catch (error) {
        console.error(
          `[notifications] {@${group}} could not be read, the message mentions nobody by it`,
          error,
        );
      }
    }),
  );
  return people;
}
