import { getTranslations } from 'next-intl/server';
import type { EffectiveSession } from '@/lib/auth/session';
import { hasLinkedChannel } from '@/lib/home/queries';
import { tutorialTrackOf } from '@/lib/tutorial/access';
import { stepOf, TRACKS, type TrackId } from '@/lib/tutorial/tracks';
import { TutorialLoader } from './tutorial-loader';

/** What to do for real once the training is over. */
const nextHref = (track: TrackId): string =>
  ({
    owner: hasLinkedChannel() ? '/members' : '/notifications',
    validator: '/events/review',
    proposer: '/events/new',
    staff: '/events/intra',
    member: '/profile#calendar',
  })[track];

/**
 * The interactive tutorial, over the pages of the platform (docs/architecture.md, "The tutorial"). Drawn by the layout, and only for somebody who
 * was never asked or is in the middle of it: the browser gets the words of their track, and no others.
 */
export async function Tutorial({ session }: { session: EffectiveSession }) {
  const { tutorial, login } = session.user;
  if (tutorial.state !== 'NEW' && tutorial.state !== 'ACTIVE') return null;
  const track = await tutorialTrackOf(session);
  if (!track) return null;
  const t = await getTranslations('tutorial');
  const steps = TRACKS[track];
  const next = nextHref(track);

  return (
    <TutorialLoader
      who={login}
      track={track}
      state={tutorial.state}
      step={stepOf(tutorial, track)}
      words={steps.map((step, index) => ({
        what: t(`steps.${step.key}.what`),
        go: t(`steps.${step.key}.go`),
        progress: t('progress', { step: index + 1, total: steps.length }),
      }))}
      next={{
        href: next,
        label: t(track === 'owner' && next === '/members' ? 'next.ownerLinked' : `next.${track}`),
      }}
      labels={{
        name: t('name'),
        welcome: t('welcome'),
        welcomeText: t('welcomeText', { count: steps.length }),
        start: t('start'),
        later: t('later'),
        kept: t('kept'),
        find: t('find'),
        skip: t('skip'),
        quit: t('quit'),
        resume: t('resume'),
        done: t('done'),
        doneText: t('doneText'),
        close: t('close'),
      }}
    />
  );
}
