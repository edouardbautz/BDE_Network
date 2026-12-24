'use server';

import { requireEventsProposer } from '@/lib/events/access';
import { prisma } from '@/lib/prisma';

/** Keeps how the caller likes the form of a new event: in steps, or everything on one page. The account is the session's; it is a choice of
 * display, so nothing is written to the history, and the page on screen already follows it: there is nothing to load again. */
export async function saveEventFormView(showAll: boolean): Promise<void> {
  const access = await requireEventsProposer();
  if (typeof showAll !== 'boolean') throw new Error('Invalid value');
  await prisma.user.update({
    where: { id: access.session.user.id },
    data: { eventFormShowAll: showAll },
  });
}
