import { z } from 'zod';
import { getEffectiveSession } from '@/lib/auth/session';
import { isApproved } from '@/lib/permissions';
import { prisma } from '@/lib/prisma';
import { fromAnotherSite } from '@/lib/same-origin';
import { tutorialTrackOf } from '@/lib/tutorial/access';
import { placeOf, stepOf, TRACKS } from '@/lib/tutorial/tracks';

export const dynamic = 'force-dynamic';

const MAX_BODY_BYTES = 200;
const NO_STORE = { 'Cache-Control': 'no-store' };
const answer = (status: number) => new Response(null, { status, headers: NO_STORE });

const progressSchema = z.strictObject({
  state: z.enum(['ACTIVE', 'LATER', 'DONE']),
  /** Absent when the tutorial is opened again: where this account left it. */
  step: z.int().min(0).optional(),
});

/**
 * Writes down where the person stands in the tutorial: their own account (the session's, never the request's), and those three columns.
 * The track is worked out here from their rights. It is a choice of display, like the other two of the account: no entry in the history.
 *
 * A route and not a server action: an action waits for its turn behind the navigation the click has just started, and draws the page again.
 */
export async function POST(request: Request) {
  const session = await getEffectiveSession();
  if (!session || !isApproved(session.user.status)) return answer(404);
  if (fromAnotherSite(request)) return answer(403);

  const text = await request.text();
  if (text.length > MAX_BODY_BYTES) return answer(413);
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    return answer(400);
  }
  const parsed = progressSchema.safeParse(body);
  const track = await tutorialTrackOf(session);
  if (!parsed.success || !track) return answer(400);
  const step = parsed.data.step ?? stepOf(session.user.tutorial, track);
  if (step >= TRACKS[track].length) return answer(400);

  await prisma.user.update({
    where: { id: session.user.id },
    data: { tutorialState: parsed.data.state, tutorialStep: step, tutorialTrack: track },
    select: { id: true },
  });
  return Response.json({ href: placeOf(TRACKS[track][step]) }, { headers: NO_STORE });
}
