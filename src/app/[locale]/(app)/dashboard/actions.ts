'use server';

import { getLocale } from 'next-intl/server';
import { getPathname } from '@/i18n/navigation';
import type { ActionTarget } from '@/lib/action-target';
import { getEffectiveSession } from '@/lib/auth/session';
import { isApproved } from '@/lib/permissions';
import { prisma } from '@/lib/prisma';

/** Hides the first steps of the caller's own home page ("Getting started"), on every device. The account is the session's; it is a choice
 * of display, so nothing is written to the history. */
export async function hideHomeSteps(): Promise<ActionTarget> {
  const session = await getEffectiveSession();
  if (!session?.user.id || !isApproved(session.user.status)) {
    throw new Error('Forbidden');
  }
  await prisma.user.update({ where: { id: session.user.id }, data: { homeStepsHidden: true } });
  return { href: getPathname({ href: '/dashboard', locale: await getLocale() }) };
}
