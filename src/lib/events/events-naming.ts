import { prisma } from '@/lib/prisma';

/**
 * The events whose answers to the staff's form name somebody, in whichever field asks for a login (the one of before 1.8 is in the column that
 * held the organizer): for the export of one's own data. Found by the login, which may be somebody else's than the author's; it is a
 * parameter, and nobody is found by an empty one.
 */
export async function eventsNaming(login: string): Promise<{ title: string; startsAt: Date }[]> {
  if (!login) return [];
  return prisma.$queryRaw`
    SELECT "title", "startsAt" FROM "Event"
    WHERE jsonb_path_exists("formAnswers", '$.* ? (@ == $login)', jsonb_build_object('login', ${login}::text))
       OR "intraOrganizerLogin" = ${login}
    ORDER BY "startsAt" DESC`;
}
