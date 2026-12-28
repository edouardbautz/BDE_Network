/**
 * The interactive tutorial (docs/architecture.md, "The tutorial"): one track for each way of using the platform, chosen from what the person
 * may really do. Pure: it says what is asked, of whom and where; the words are in the catalog (`tutorial.steps.<key>`).
 */
export type TrackId = 'owner' | 'validator' | 'proposer' | 'staff' | 'member';

/** The training pages: the real components of the platform with invented data (`app/[locale]/(app)/tutorial/<scene>`). */
export const SCENES = ['calendar', 'channel', 'event', 'intra', 'review', 'role', 'sent'] as const;
export type Scene = (typeof SCENES)[number];

export const sceneHref = (scene: Scene) => `/tutorial/${scene}`;

export interface TutorialStep {
  /** Its words in the catalog, and its name in the tests. */
  key: string;
  /** The `data-tour` marks of the real element to go for: the first one on screen is the one shown. */
  target: readonly string[];
  /** Shown while the element is not on screen: what leads to it (the list, once the page was loaded again on the second screen). */
  before?: string;
  /** The page it is on. None: the menu, which is on every page. */
  at?: string;
  /**
   * What finishes the step. `click`: a click on the element. `appears`: another element shows up (the form is on its last step).
   * `practice`: the training page says that the action was done (see signal.ts).
   */
  done: 'click' | { appears: string } | { practice: string };
  /** The element that is clicked in the end, when it is not the one shown (an entry of a menu that opens first). */
  through?: string;
  /** The click goes to a training page instead of where the element leads. */
  opens?: Scene;
}

const MENU_EVENTS: TutorialStep = { key: 'events', target: ['nav:events'], done: 'click' };
const FORM_NEXT: TutorialStep = {
  key: 'formNext',
  target: ['form-next'],
  at: sceneHref('event'),
  done: { appears: 'form-send' },
};

export const TRACKS: Record<TrackId, readonly TutorialStep[]> = {
  member: [
    MENU_EVENTS,
    { key: 'view', target: ['view'], at: '/events', done: 'click' },
    {
      key: 'account',
      target: ['account'],
      through: 'profile',
      done: 'click',
      opens: 'calendar',
    },
    { key: 'copyLink', target: ['copy'], at: sceneHref('calendar'), done: 'click' },
    { key: 'homeNews', target: ['nav:dashboard'], done: 'click' },
  ],
  proposer: [
    MENU_EVENTS,
    { key: 'propose', target: ['create'], at: '/events', done: 'click', opens: 'event' },
    FORM_NEXT,
    {
      key: 'send',
      target: ['form-send'],
      before: 'form-next',
      at: sceneHref('event'),
      done: { practice: 'event' },
    },
    { key: 'follow', target: ['proposal'], at: sceneHref('sent'), done: 'click' },
    { key: 'homeProposals', target: ['nav:dashboard'], done: 'click' },
  ],
  validator: [
    MENU_EVENTS,
    {
      key: 'review',
      target: ['tab:/events/review'],
      at: '/events',
      done: 'click',
      opens: 'review',
    },
    {
      key: 'approve',
      target: ['approve'],
      at: sceneHref('review'),
      done: { practice: 'approve' },
    },
    {
      key: 'refuse',
      target: ['refuse'],
      at: sceneHref('review'),
      done: { practice: 'refuse' },
    },
    { key: 'create', target: ['create'], at: '/events', done: 'click', opens: 'event' },
    FORM_NEXT,
    {
      key: 'publish',
      target: ['form-send'],
      before: 'form-next',
      at: sceneHref('event'),
      done: { practice: 'event' },
    },
  ],
  owner: [
    { key: 'settings', target: ['nav:settings'], done: 'click' },
    {
      key: 'notifications',
      target: ['line:notifications'],
      at: '/settings',
      done: 'click',
      opens: 'channel',
    },
    {
      key: 'channel',
      target: ['channel:discord'],
      at: sceneHref('channel'),
      done: { practice: 'channel' },
    },
    { key: 'members', target: ['nav:members'], done: 'click' },
    { key: 'roles', target: ['tab:/roles'], at: '/members', done: 'click' },
    { key: 'createRole', target: ['create-role'], at: '/roles', done: 'click', opens: 'role' },
    {
      key: 'saveRole',
      target: ['save-role'],
      at: sceneHref('role'),
      done: { practice: 'role' },
    },
  ],
  staff: [
    {
      key: 'intra',
      target: ['nav:eventsIntra', 'tab:/events/intra', 'nav:events'],
      done: 'click',
      opens: 'intra',
    },
    { key: 'request', target: ['request'], at: sceneHref('intra'), done: 'click' },
    {
      key: 'copyField',
      target: ['copy'],
      before: 'request',
      at: sceneHref('intra'),
      done: 'click',
    },
    {
      key: 'published',
      target: ['published'],
      before: 'request',
      at: sceneHref('intra'),
      done: { practice: 'published' },
    },
    {
      key: 'refuseRequest',
      target: ['refuse'],
      before: 'request',
      at: sceneHref('intra'),
      done: { practice: 'refuse' },
    },
  ],
};

export interface TutorialFacts {
  isOwner: boolean;
  canView: boolean;
  canPropose: boolean;
  canValidate: boolean;
  /** Answers the requests to publish on the intra (the school's staff). */
  canPublishOnIntra: boolean;
}

/** The track of a person: the one of the most they can do. Null for whoever has nothing to learn here (no event to see, nothing to set up). */
export function trackFor(facts: TutorialFacts): TrackId | null {
  if (facts.isOwner) return 'owner';
  if (facts.canValidate) return 'validator';
  if (facts.canPropose) return 'proposer';
  if (facts.canPublishOnIntra) return 'staff';
  return facts.canView ? 'member' : null;
}

/** The training pages a track goes through: the only ones that exist for whoever follows it. */
export function scenesOf(track: TrackId): readonly Scene[] {
  const visited = TRACKS[track].flatMap(({ at, opens }) => [opens && sceneHref(opens), at]);
  return SCENES.filter((scene) => visited.includes(sceneHref(scene)));
}

export interface TutorialProgress {
  state: 'NEW' | 'ACTIVE' | 'LATER' | 'DONE';
  step: number;
  track: string | null;
}

/** The step to show: where the person left this track, or its first one when they left another (their rights changed) or finished it. */
export function stepOf(progress: TutorialProgress, track: TrackId): number {
  if (progress.track !== track || progress.state === 'DONE') return 0;
  return Math.min(Math.max(0, progress.step), TRACKS[track].length - 1);
}

/** Where to go to do a step: its page, or Home for what is in the menu. */
export const placeOf = (step: TutorialStep | undefined) => step?.at ?? '/dashboard';
