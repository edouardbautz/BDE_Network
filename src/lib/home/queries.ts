import { getConfig } from '@/config';
import { DEFAULT_ACCENT } from '@/config/schema';
import { DEFAULT_LOGO_PATH } from '@/lib/branding/storage';
import { prisma } from '@/lib/prisma';
import { setting } from '@/lib/settings/runtime';
import type { OwnerFacts } from './steps';

// What the home page reads besides the events: the state of the person's first steps, and what waits for an answer.

/** The two roles every platform starts with (migration 20261005180000_custom_roles): another one is a role the BDE made. */
const FIRST_ROLE_IDS = ['role-admin', 'role-member'];

/** What the account itself says about its first steps. The id comes from a checked session (Prisma drops an undefined filter). */
export async function accountSteps(
  userId: string,
): Promise<{ hidden: boolean; hasCalendarLink: boolean }> {
  const account = await prisma.user.findUniqueOrThrow({
    where: { id: userId },
    select: { homeStepsHidden: true, calendarToken: true },
  });
  return { hidden: account.homeStepsHidden, hasCalendarLink: account.calendarToken !== null };
}

/** Whether the platform can write to anybody: a channel is linked. */
export function hasLinkedChannel(): boolean {
  return Boolean(
    setting('DISCORD_WEBHOOK_URL') || setting('SLACK_WEBHOOK_URL') || setting('SMTP_HOST'),
  );
}

/** How far the BDE is with its own platform. */
export async function ownerFacts(eventsEnabled: boolean): Promise<OwnerFacts> {
  const { bde } = getConfig();
  const [role, member, event] = await Promise.all([
    prisma.role.findFirst({
      where: { id: { notIn: FIRST_ROLE_IDS } },
      select: { id: true },
    }),
    prisma.user.findFirst({ where: { status: 'MEMBER' }, select: { id: true } }),
    eventsEnabled ? prisma.event.findFirst({ select: { id: true } }) : null,
  ]);
  return {
    hasIdentity:
      bde.logoPath !== DEFAULT_LOGO_PATH ||
      bde.accentColor.toLowerCase() !== DEFAULT_ACCENT.toLowerCase(),
    hasRole: role !== null,
    hasMember: member !== null,
    hasChannel: hasLinkedChannel(),
    hasEvent: eventsEnabled ? event !== null : null,
  };
}

/** The people who ask for access, the oldest request first. */
export async function listAccessRequests(): Promise<string[]> {
  const waiting = await prisma.user.findMany({
    where: { status: 'PENDING' },
    select: { fullName: true },
    orderBy: { createdAt: 'asc' },
  });
  return waiting.map((person) => person.fullName);
}
