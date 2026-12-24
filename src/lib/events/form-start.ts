import { prisma } from '@/lib/prisma';
import type { IntraColumns } from './intra';

const INTRA_COLUMNS = {
  intraOrganizerLogin: true,
  intraAudience: true,
  intraMaxPeople: true,
  intraWaitingList: true,
  intraKind: true,
  intraUnsubscribeHours: true,
  intraKeywords: true,
} as const;

/**
 * How the form of a new event starts for this person: in steps or on one page (their choice), and what they said for the intra the
 * last time they wrote an event, when the platform publishes there (their own events only: nobody is shown what another filled in).
 */
export async function formStartOf(
  user: { id: string; login: string },
  intra: boolean,
): Promise<{ showAll: boolean; lastIntra: IntraColumns | null }> {
  const [account, lastIntra] = await Promise.all([
    prisma.user.findUnique({ where: { id: user.id }, select: { eventFormShowAll: true } }),
    intra
      ? prisma.event.findFirst({
          where: { authorLogin: user.login, intraAudience: { not: null } },
          orderBy: { createdAt: 'desc' },
          select: INTRA_COLUMNS,
        })
      : null,
  ]);
  return { showAll: account?.eventFormShowAll ?? false, lastIntra };
}
