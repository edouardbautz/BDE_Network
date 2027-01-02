import { cache } from 'react';
import { prisma } from '@/lib/prisma';

/** What waits for an answer, by kind: null for what the person looking cannot answer (it is then not counted, nor told). */
export interface Waiting {
  /** The proposals to validate, and since when the oldest waits. */
  proposals: { count: number; oldest: Date | null } | null;
  /** The people who ask for access. */
  requests: number | null;
  /** What the staff has to publish on the intra, or to update there. */
  intra: number | null;
}

interface Row {
  proposals: number | null;
  /** Seconds since 1970: the column holds UTC without saying it, and a number leaves nobody to guess its zone. */
  oldest: number | null;
  requests: number | null;
  intra: number | null;
}

/**
 * The counters of the menu and of the home page, in one statement for every page, whatever the person may answer. The arguments are the
 * person's rights (`true`: they answer this kind); with none, nothing is asked of the database. Kept for the request (`cache`): the
 * layout and the page ask with the same rights.
 */
export const waitingFor = cache(
  async (
    proposals: boolean,
    requests: boolean,
    intra: boolean,
    /** The staff has a form of its own: an event that is over is no longer worth a sending. */
    byForm = false,
  ): Promise<Waiting> => {
    if (!proposals && !requests && !intra) return { proposals: null, requests: null, intra: null };
    const [row] = await prisma.$queryRaw<Row[]>`
      SELECT
        CASE WHEN ${proposals}::boolean
          THEN (SELECT count(*)::int FROM "Event" WHERE status = 'PROPOSED') END AS proposals,
        CASE WHEN ${proposals}::boolean
          THEN (SELECT extract(epoch FROM min("proposedAt"))::float8 FROM "Event" WHERE status = 'PROPOSED') END AS oldest,
        CASE WHEN ${requests}::boolean
          THEN (SELECT count(*)::int FROM "User" WHERE status = 'PENDING') END AS requests,
        CASE WHEN ${intra}::boolean
          THEN (SELECT count(*)::int FROM "IntraRequest" r JOIN "Event" e ON e.id = r."eventId"
            WHERE CASE WHEN ${byForm}::boolean
              THEN r.status <> 'PUBLISHED' AND COALESCE(e."recurrenceUntil", e."endsAt") > (now() AT TIME ZONE 'UTC')
              ELSE r.status IN ('PENDING', 'OUTDATED') END) END AS intra`;
    return {
      proposals: proposals
        ? {
            count: row?.proposals ?? 0,
            oldest: row?.oldest == null ? null : new Date(Math.round(row.oldest * 1000)),
          }
        : null,
      requests: requests ? (row?.requests ?? 0) : null,
      intra: intra ? (row?.intra ?? 0) : null,
    };
  },
);
