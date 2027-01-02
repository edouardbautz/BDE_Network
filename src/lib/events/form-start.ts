import { Prisma } from '@/generated/prisma/client';
import { prisma } from '@/lib/prisma';
import type { IntraColumns } from './intra';

/**
 * What this person said for the staff the last time they wrote an event, for the form of a new one (their own events only: nobody is
 * shown what another filled in). Only what stays the same from one event to the next is taken from it (`rawIntraFromLast`).
 */
export function lastIntraOf(login: string): Promise<IntraColumns | null> {
  return prisma.event.findFirst({
    where: { authorLogin: login, formAnswers: { not: Prisma.DbNull } },
    orderBy: { createdAt: 'desc' },
    select: { formAnswers: true },
  });
}
