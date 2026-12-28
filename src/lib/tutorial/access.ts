import { notFound } from 'next/navigation';
import { requireApprovedSession } from '@/lib/auth/require-session';
import type { EffectiveSession } from '@/lib/auth/session';
import { canPublishOnIntra, getEventsAccess, getIntraAccess } from '@/lib/events/access';
import { canManageSettings } from '@/lib/permissions';
import { scenesOf, trackFor, type Scene, type TrackId } from './tracks';

/** The track of the person who is signed in, from their rights of this moment and what is turned on. */
export async function tutorialTrackOf(session: EffectiveSession): Promise<TrackId | null> {
  const [events, intra] = await Promise.all([getEventsAccess(), getIntraAccess()]);
  return trackFor({
    isOwner: canManageSettings(session.user),
    canView: events !== null,
    canPropose: events?.canPropose ?? false,
    canValidate: events?.canValidate ?? false,
    canPublishOnIntra: intra !== null && canPublishOnIntra(session.user),
  });
}

/** The gate of a training page: it exists for whoever has it on their track, and for nobody else. */
export async function requireScene(scene: Scene): Promise<{ track: TrackId }> {
  const session = await requireApprovedSession();
  const track = await tutorialTrackOf(session);
  if (!track || !scenesOf(track).includes(scene)) notFound();
  return { track };
}
