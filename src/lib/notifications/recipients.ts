import type { Prisma } from '@/generated/prisma/client';
import { prisma } from '@/lib/prisma';

/** Email addresses of the owners of the platform: who is told that the backups do not work. */
export async function emailsOfOwners(): Promise<string[]> {
  const owners = await prisma.user.findMany({
    where: { status: 'OWNER' },
    select: { email: true },
  });
  return owners.map((owner) => owner.email);
}

/** The accounts that hold `permission`: see `emailsOfHolders`. */
export const holdersOf = (permission: string) =>
  ({
    OR: [
      { status: 'OWNER' },
      {
        status: 'MEMBER',
        role: { OR: [{ allPermissions: true }, { permissions: { has: permission } }] },
      },
    ],
  }) satisfies Prisma.UserWhereInput;

/**
 * Email addresses of everyone who holds `permission`: the owners (they hold everything), the
 * members whose role grants every permission, and the members whose role lists it. Used to tell the
 * people who can act on something (approve a request, run the events) when nobody more specific
 * is concerned.
 */
export async function emailsOfHolders(permission: string): Promise<string[]> {
  const holders = await prisma.user.findMany({
    where: holdersOf(permission),
    select: { email: true },
  });
  return holders.map((holder) => holder.email);
}
