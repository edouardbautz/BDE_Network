import { prisma } from '@/lib/prisma';
import type { IntraColumns, IntraKeptField } from './intra';

/** Only what stays the same from one event to the next (`INTRA_KEPT_FIELDS`). */
const KEPT_COLUMNS = {
  intraOrganizerLogin: true,
  intraAudience: true,
  intraKind: true,
  intraUnsubscribeHours: true,
} as const satisfies Record<IntraKeptField, true>;

/**
 * What this person said for the intra the last time they wrote an event, for the form of a new one (their own events only: nobody is
 * shown what another filled in).
 */
export function lastIntraOf(login: string): Promise<Pick<IntraColumns, IntraKeptField> | null> {
  return prisma.event.findFirst({
    where: { authorLogin: login, intraAudience: { not: null } },
    orderBy: { createdAt: 'desc' },
    select: KEPT_COLUMNS,
  });
}
