import { FIXTURES } from '../dataset';
import type { PersonaKey, PlatformVariant } from '../personas';
import { publishesOnIntra, LOCALE, can, isApproved, isOwner } from './model';

/**
 * Who may open what: every page and API route of the platform, for each persona, on a platform run with the events
 * module on and off. It is the expectation; `run.ts` plays it against the real image, and `coverage.test.ts` fails
 * when a page or a route of the source is missing from it (or the matrix names one that is gone).
 *
 * "denied" is any answer that does not show the content (the page is not found, or the visitor is sent elsewhere).
 * Where the platform's rule is more precise (a visitor is sent to the login page, somebody who waits for approval to
 * the waiting page) the expectation says so.
 */

export type Expect =
  | { kind: 'ok' }
  | { kind: 'denied' }
  | { kind: 'redirect'; to: string }
  | { kind: 'notFound' }
  | { kind: 'status'; codes: readonly number[] };

export interface Probe {
  /** What this request is, in a few words. */
  label: string;
  /** The path to open (with the query), from the root of the site. */
  path: string;
  /** What each persona must get. `cookie` is whose session cookie is sent, for the routes that take a token instead. */
  expect(who: PersonaKey, variant: PlatformVariant): Expect;
  /** Only run it for these variants (default: both). */
  variants?: readonly PlatformVariant[];
  /** How it is asked when it is not a plain GET (a route that takes a body). */
  init?: RequestInit;
}

export interface RouteSpec {
  /** The route as `discover.ts` names it. */
  route: string;
  probes: readonly Probe[];
}

const ok: Expect = { kind: 'ok' };
const denied: Expect = { kind: 'denied' };
const notFound: Expect = { kind: 'notFound' };
const redirect = (to: string): Expect => ({ kind: 'redirect', to });
const status = (...codes: number[]): Expect => ({ kind: 'status', codes });

/** The subjects of the settings, written down here on their own: `lib/settings/sections.ts` is what is checked. */
const SETTINGS_SECTIONS = [
  'identity',
  'events',
  'staff',
  'owners',
  'campuses',
  'connection',
  'features',
  'backups',
];

const at = (path: string) => `/${LOCALE}${path}`;

/** What the layout of the application does before any page: a visitor (or a removed member) signs in, a pending account waits. */
function entrance(who: PersonaKey): Expect | null {
  if (who === 'anonymous' || who === 'deleted') return redirect(at(''));
  if (who === 'pending') return redirect(at('/pending'));
  return null;
}

/** A page of the application: the entrance first, then the rule of the page. */
const inApp = (who: PersonaKey, rule: () => Expect): Expect => entrance(who) ?? rule();

const eventsOff = (variant: PlatformVariant) => variant === 'events-disabled';

/** Who sees the requests for the intra: the staff, those who follow them, those who ask for them, and those who run the events. */
const followsIntra = (who: PersonaKey, variant: PlatformVariant) =>
  // (the pages do not exist while the platform does not publish on the intra, validators included)
  publishesOnIntra(variant) &&
  (can(who, 'events.intra_publish', variant) ||
    can(who, 'events.intra_view', variant) ||
    can(who, 'events.intra_request', variant) ||
    can(who, 'events.validate', variant));

/** The training pages of the tutorial, each for whoever has it on their track. */
const trainsOn = (who: PersonaKey, variant: PlatformVariant): readonly string[] => {
  if (isOwner(who)) return ['channel', 'role'];
  if (can(who, 'events.validate', variant)) return ['review', 'event'];
  if (can(who, 'events.propose', variant)) return ['event', 'sent'];
  if (can(who, 'events.intra_publish', variant)) return ['intra'];
  return can(who, 'events.view', variant) ? ['calendar'] : [];
};

type Kind = keyof typeof FIXTURES.events;
const EVENT_KINDS: readonly Kind[] = [
  'confirmed',
  'draft',
  'proposed',
  'ownDraft',
  'ownProposed',
  'ownConfirmed',
  'series',
];

const isPublished = (kind: Kind) =>
  kind === 'confirmed' || kind === 'ownConfirmed' || kind === 'series';
const isOwnByProposer = (kind: Kind) =>
  kind === 'ownDraft' || kind === 'ownProposed' || kind === 'ownConfirmed';

/** Whether this persona sees the event at all (a draft or a proposal is for those who validate, and for its own author). */
function seesEvent(who: PersonaKey, kind: Kind): boolean {
  // The calendar is for those who hold "view": the school's staff holds the right to publish on the intra and nothing else.
  if (!can(who, 'events.view')) return false;
  if (isPublished(kind)) return true;
  if (can(who, 'events.validate')) return true;
  return who === 'proposer' && isOwnByProposer(kind);
}

/** Whether this persona may edit it: those who validate anything, a proposer their own events that are not published. */
function mayEditEvent(who: PersonaKey, kind: Kind): boolean {
  if (can(who, 'events.validate')) return true;
  return who === 'proposer' && (kind === 'ownDraft' || kind === 'ownProposed');
}

const eventProbes = (
  suffix: string,
  rule: (who: PersonaKey, kind: Kind | 'missing', variant: PlatformVariant) => Expect,
  prefix = '',
): Probe[] =>
  [...EVENT_KINDS, 'missing' as const].map((kind) => ({
    label: `event: ${kind}`,
    path: `${prefix}${at(`/events/${kind === 'missing' ? 'qa-fx-missing' : FIXTURES.events[kind]}${suffix}`)}`,
    expect: (who, variant) => rule(who, kind, variant),
  }));

export const PAGES: readonly RouteSpec[] = [
  {
    route: '/',
    probes: [
      {
        label: 'the login page',
        path: at(''),
        // Somebody signed in is sent on: the waiting page, or the dashboard.
        expect: (who) =>
          who === 'anonymous' || who === 'deleted'
            ? ok
            : who === 'pending'
              ? redirect(at('/pending'))
              : redirect(at('/dashboard')),
      },
    ],
  },
  {
    route: '/privacy',
    probes: [{ label: 'the privacy policy', path: at('/privacy'), expect: () => ok }],
  },
  {
    route: '/auth-error',
    probes: [
      {
        label: 'the sign-in refused page',
        path: at('/auth-error'),
        // Like the login page: somebody who is signed in has nothing to be told about a refusal, and is sent on.
        expect: (who) =>
          who === 'anonymous' || who === 'deleted'
            ? ok
            : who === 'pending'
              ? redirect(at('/pending'))
              : redirect(at('/dashboard')),
      },
    ],
  },
  {
    route: '/unavailable',
    probes: [{ label: 'the database is down page', path: at('/unavailable'), expect: () => ok }],
  },
  {
    route: '/identifiers',
    probes: [
      {
        // The step of the first sign-in: the QA platform posts nowhere (no webhook), so nobody has an id to give and everybody is sent where
        // they belong. The step itself, with a platform configured, is played by qa/browsers/mention-ids.spec.ts.
        // The owner who still has an id to give keeps the settings (and nothing else): that exception adds no page or action to this matrix, and is played there too.
        label: 'the step that asks the ids, with nothing to ask',
        path: at('/identifiers'),
        expect: (who) =>
          who === 'anonymous' || who === 'deleted'
            ? redirect(at(''))
            : who === 'pending'
              ? redirect(at('/pending'))
              : redirect(at('/dashboard')),
      },
    ],
  },
  {
    route: '/pending',
    probes: [
      {
        label: 'the waiting page',
        path: at('/pending'),
        expect: (who) =>
          who === 'pending'
            ? ok
            : who === 'anonymous' || who === 'deleted'
              ? redirect(at(''))
              : redirect(at('/dashboard')),
      },
    ],
  },
  {
    route: '/setup',
    // The installer exists for a platform with nothing decided; once installed it is a 404 for good, for everybody.
    probes: [
      { label: 'the installer, once installed', path: at('/setup'), expect: () => notFound },
    ],
  },
  {
    route: '/[...rest]',
    probes: [
      {
        label: 'an address that does not exist',
        path: at('/this/does/not/exist'),
        expect: () => notFound,
      },
      // A path that tries to climb out of the site is just another address that does not exist.
      { label: 'a path that climbs', path: at('/..%2f..%2fetc%2fpasswd'), expect: () => notFound },
    ],
  },
  {
    route: '/dashboard',
    probes: [
      { label: 'the dashboard', path: at('/dashboard'), expect: (who) => inApp(who, () => ok) },
    ],
  },
  {
    route: '/profile',
    probes: [{ label: 'the profile', path: at('/profile'), expect: (who) => inApp(who, () => ok) }],
  },
  {
    route: '/events',
    probes: [
      {
        label: 'the calendar',
        path: at('/events'),
        expect: (who, variant) =>
          inApp(who, () => (eventsOff(variant) || !can(who, 'events.view') ? notFound : ok)),
      },
      {
        label: 'the list',
        path: at('/events?view=list'),
        expect: (who, variant) =>
          inApp(who, () => (eventsOff(variant) || !can(who, 'events.view') ? notFound : ok)),
      },
    ],
  },
  {
    route: '/events/new',
    probes: [
      {
        label: 'the form of a new event',
        path: at('/events/new'),
        expect: (who, variant) =>
          inApp(who, () =>
            eventsOff(variant) || !can(who, 'events.view')
              ? notFound
              : can(who, 'events.propose') || can(who, 'events.validate')
                ? ok
                : redirect(at('/events')),
          ),
      },
      // Duplicating: the form opened on an event the person may see. One they may not see is not found, like its own page.
      ...(['confirmed', 'ownDraft', 'draft', 'missing'] as const).map((kind): Probe => ({
        label: `the form of a copy: ${kind}`,
        path: at(
          `/events/new?from=${kind === 'missing' ? 'does-not-exist' : FIXTURES.events[kind]}`,
        ),
        expect: (who, variant) =>
          inApp(who, () => {
            if (eventsOff(variant) || !can(who, 'events.view')) return notFound;
            const validates = can(who, 'events.validate');
            if (!validates && !can(who, 'events.propose')) return redirect(at('/events'));
            const sees =
              kind === 'confirmed' ||
              (kind === 'ownDraft' && (validates || who === 'proposer')) ||
              (kind === 'draft' && validates);
            return sees ? ok : notFound;
          }),
      })),
    ],
  },
  {
    route: '/events/review',
    probes: [
      {
        label: 'the proposals to validate',
        path: at('/events/review'),
        expect: (who, variant) =>
          inApp(who, () => (can(who, 'events.validate', variant) ? ok : denied)),
      },
    ],
  },
  {
    route: '/events/intra',
    probes: [
      {
        label: 'the requests to publish on the intra',
        path: at('/events/intra'),
        expect: (who, variant) => inApp(who, () => (followsIntra(who, variant) ? ok : denied)),
      },
    ],
  },
  {
    route: '/events/intra/[id]',
    probes: [
      ...(['intraPending', 'intraPublished', 'intraOutdated', 'intraRefused'] as const).map(
        (kind): Probe => ({
          label: `a request for the intra: ${kind}`,
          path: at(`/events/intra/${FIXTURES.events[kind]}`),
          expect: (who, variant) =>
            inApp(who, () => {
              if (!followsIntra(who, variant)) return denied;
              // the staff has a form of its own: everything is on the page of the event
              return variant === 'events-form'
                ? redirect(at(`/events/${FIXTURES.events[kind]}`))
                : ok;
            }),
        }),
      ),
      {
        label: 'an event that has no request',
        path: at(`/events/intra/${FIXTURES.events.confirmed}`),
        expect: (who, variant) =>
          inApp(who, () => (followsIntra(who, variant) ? notFound : denied)),
      },
      {
        label: 'a request that does not exist',
        path: at('/events/intra/qa-fx-missing'),
        expect: (who, variant) =>
          inApp(who, () => (followsIntra(who, variant) ? notFound : denied)),
      },
    ],
  },
  {
    route: '/events/shared-calendar',
    probes: [
      {
        label: 'the link of the BDE calendar',
        path: at('/events/shared-calendar'),
        expect: (who, variant) =>
          inApp(who, () => (can(who, 'events.shared_calendar', variant) ? ok : denied)),
      },
    ],
  },
  {
    route: '/events/[id]',
    probes: eventProbes('', (who, kind, variant) =>
      inApp(who, () =>
        eventsOff(variant) || kind === 'missing' || !seesEvent(who, kind) ? notFound : ok,
      ),
    ),
  },
  {
    route: '/events/[id]/edit',
    probes: eventProbes('/edit', (who, kind, variant) =>
      inApp(who, () => {
        if (eventsOff(variant) || !can(who, 'events.view')) return notFound;
        // Somebody who cannot write events is sent back to the event, whatever it is (before anything is looked up).
        if (!can(who, 'events.propose') && !can(who, 'events.validate'))
          return redirect(
            at(`/events/${kind === 'missing' ? 'qa-fx-missing' : FIXTURES.events[kind]}`),
          );
        if (kind === 'missing' || !seesEvent(who, kind)) return notFound;
        return mayEditEvent(who, kind) ? ok : redirect(at(`/events/${FIXTURES.events[kind]}`));
      }),
    ),
  },
  {
    route: '/members',
    probes: [
      {
        label: 'the members',
        path: at('/members'),
        expect: (who) => inApp(who, () => (can(who, 'members.manage') ? ok : denied)),
      },
    ],
  },
  {
    route: '/roles',
    probes: [
      {
        label: 'the roles',
        path: at('/roles'),
        expect: (who) => inApp(who, () => (can(who, 'roles.manage') ? ok : denied)),
      },
    ],
  },
  {
    route: '/roles/new',
    probes: [
      {
        label: 'a new role',
        path: at('/roles/new'),
        expect: (who) => inApp(who, () => (can(who, 'roles.manage') ? ok : denied)),
      },
    ],
  },
  ...['calendar', 'channel', 'event', 'intra', 'review', 'role', 'sent'].map(
    (scene): RouteSpec => ({
      route: `/tutorial/${scene}`,
      probes: [
        {
          label: `the training page: ${scene}`,
          path: at(`/tutorial/${scene}`),
          expect: (who, variant) =>
            inApp(who, () => (trainsOn(who, variant).includes(scene) ? ok : notFound)),
        },
      ],
    }),
  ),
  {
    route: '/notifications',
    probes: [
      {
        label: 'the notifications',
        path: at('/notifications'),
        expect: (who) => inApp(who, () => (can(who, 'notifications.templates') ? ok : denied)),
      },
      {
        label: 'a notification of the members, on its Slack tab',
        path: at('/notifications?type=memberRemoved'),
        expect: (who) => inApp(who, () => (can(who, 'notifications.templates') ? ok : denied)),
      },
      {
        label: 'a notification about the backups, which exists whatever the modules',
        path: at('/notifications?type=backupFailed'),
        expect: (who) => inApp(who, () => (can(who, 'notifications.templates') ? ok : denied)),
      },
      {
        label: 'a notification that does not exist (the first one is shown)',
        path: at('/notifications?type=nothing'),
        expect: (who) => inApp(who, () => (can(who, 'notifications.templates') ? ok : denied)),
      },
    ],
  },
  {
    route: '/roles/[id]',
    probes: [
      {
        label: 'the default role',
        path: at('/roles/role-member'),
        expect: (who) => inApp(who, () => (can(who, 'roles.manage') ? ok : denied)),
      },
      {
        label: 'a role that does not exist',
        path: at('/roles/role-qa-missing'),
        expect: (who) => inApp(who, () => (can(who, 'roles.manage') ? notFound : denied)),
      },
    ],
  },
  {
    route: '/audit-log',
    probes: [
      {
        label: 'the audit log',
        path: at('/audit-log'),
        expect: (who) => inApp(who, () => (isOwner(who) ? ok : denied)),
      },
    ],
  },
  {
    route: '/settings',
    probes: [
      {
        label: 'the settings',
        path: at('/settings'),
        expect: (who) => inApp(who, () => (isOwner(who) ? ok : denied)),
      },
      // each subject is an address of its own: the list hiding a line would protect nothing
      ...SETTINGS_SECTIONS.map((section) => ({
        label: `the settings, "${section}"`,
        path: at(`/settings?section=${section}`),
        expect: (who: PersonaKey) => inApp(who, () => (isOwner(who) ? ok : denied)),
      })),
      {
        label: 'the settings, a subject that does not exist',
        path: at('/settings?section=nothing'),
        expect: (who) => inApp(who, () => (isOwner(who) ? ok : denied)),
      },
    ],
  },
];

/** The persona's feed token is read from the database by the run; this marks which probe uses whose. */
export const FEED_OF = (who: PersonaKey) => `feed-of:${who}`;

const csv = (variant: PlatformVariant) => (eventsOff(variant) ? status(404) : status(200));

export const API: readonly RouteSpec[] = [
  {
    route: '/api/health',
    probes: [{ label: 'liveness and database', path: '/api/health', expect: () => status(200) }],
  },
  {
    route: '/api/logo',
    probes: [
      {
        label: 'no logo has been uploaded',
        path: '/api/logo?v=0000000000000000',
        expect: () => status(404),
      },
      {
        label: 'a version that is not one',
        path: '/api/logo?v=../../etc/passwd',
        expect: () => status(404),
      },
      { label: 'no version', path: '/api/logo', expect: () => status(404) },
    ],
  },
  {
    route: '/api/logo/icon/[size]',
    probes: [
      {
        label: 'no logo has been uploaded',
        path: '/api/logo/icon/192?v=0000000000000000',
        expect: () => status(404),
      },
      {
        label: 'a size that is not one',
        path: '/api/logo/icon/999?v=0000000000000000',
        expect: () => status(404),
      },
      {
        label: 'a size that is a path',
        path: '/api/logo/icon/..%2f..%2fetc?v=0000000000000000',
        expect: () => status(404),
      },
      {
        label: 'the logo of the settings, none uploaded',
        path: '/api/logo/icon/48',
        expect: () => status(404),
      },
    ],
  },
  {
    route: '/api/manifest',
    probes: [
      {
        label: 'what a phone reads to add the platform',
        path: '/api/manifest',
        expect: () => status(200),
      },
    ],
  },
  {
    route: '/favicon.ico',
    probes: [
      {
        label: 'the icon some readers ask for',
        path: '/favicon.ico',
        expect: () => redirect('/icons/icon-48.png'),
      },
    ],
  },
  {
    route: '/api/auth/[...nextauth]',
    probes: [
      { label: 'the session of the visitor', path: '/api/auth/session', expect: () => status(200) },
      { label: 'the providers', path: '/api/auth/providers', expect: () => status(200) },
      { label: 'the CSRF token', path: '/api/auth/csrf', expect: () => status(200) },
    ],
  },
  {
    route: '/api/me/export',
    probes: [
      {
        label: 'one’s own data',
        path: '/api/me/export',
        // Who has an account can take their data away: a visitor or a removed member has none.
        expect: (who) => (isApproved(who) || who === 'pending' ? status(200) : status(401)),
      },
    ],
  },
  {
    route: '/api/me/tutorial',
    probes: [
      {
        label: 'where one stands in the tutorial, with a state that does not exist',
        path: '/api/me/tutorial',
        // (a probe that would succeed would write in the account: the browser journeys play it)
        expect: (who) => (isApproved(who) ? status(400) : status(404)),
        init: {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ state: 'WON', step: 0 }),
        },
      },
      {
        label: 'where one stands in the tutorial, asked from another site',
        path: '/api/me/tutorial',
        expect: (who) => (isApproved(who) ? status(403) : status(404)),
        init: {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Origin: 'https://evil.example' },
          body: JSON.stringify({ state: 'DONE', step: 0 }),
        },
      },
    ],
  },
  {
    route: '/api/updates',
    probes: [
      {
        label: 'the notice of a new version',
        path: '/api/updates',
        // Owners only, and a bare 404 for everybody else: the route must not even say that it exists.
        expect: (who) => (isOwner(who) ? status(200) : status(404)),
      },
    ],
  },
  {
    route: '/api/backups/download',
    probes: [
      {
        label: 'a download with a passphrase that is too short',
        path: '/api/backups/download',
        // Owners only, and a bare 404 for everybody else. The owner is answered a refusal (400) and nothing is written to the audit log:
        // a probe that would succeed would change the database, which a reading must not do.
        expect: (who) => (isOwner(who) ? status(400) : status(404)),
        init: {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            name: 'bde-auto-2026-10-26_02-00-00Z.tar.gz',
            passphrase: 'short',
          }),
        },
      },
      {
        label: 'a download asked from another site',
        path: '/api/backups/download',
        expect: (who) => (isOwner(who) ? status(403) : status(404)),
        init: {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Origin: 'https://evil.example' },
          body: JSON.stringify({
            name: 'bde-auto-2026-10-26_02-00-00Z.tar.gz',
            passphrase: 'a long enough passphrase',
          }),
        },
      },
      {
        label: 'a download asked with a GET',
        path: '/api/backups/download',
        // The route only takes a POST: Next.js answers 405 to everybody, owners included.
        expect: () => status(405),
      },
    ],
  },
  {
    route: '/api/events/[id]/ics',
    probes: [
      ...EVENT_KINDS.map((kind): Probe => ({
        label: `add to my calendar: ${kind}`,
        path: `/api/events/${FIXTURES.events[kind]}/ics`,
        expect: (who, variant) =>
          isApproved(who) && !eventsOff(variant) && seesEvent(who, kind)
            ? status(200)
            : status(404, 401),
      })),
      {
        label: 'add to my calendar: an event that does not exist',
        path: '/api/events/qa-fx-missing/ics',
        expect: () => status(404, 401),
      },
    ],
  },
  {
    route: '/api/calendar/[token]',
    probes: [
      ...(['member', 'proposer', 'validator', 'custom', 'admin', 'owner'] as const).map(
        (owner): Probe => ({
          label: `the subscription feed of the ${owner}`,
          path: `/api/calendar/${FEED_OF(owner)}`,
          // The link is the credential: no cookie is needed (or looked at); a module that is off has no feed.
          expect: (who, variant) => (who === 'anonymous' ? csv(variant) : csv(variant)),
        }),
      ),
      {
        label: 'a token nobody has',
        path: `/api/calendar/${'A'.repeat(43)}`,
        expect: () => status(404),
      },
      {
        label: 'a token of the wrong shape',
        path: '/api/calendar/short',
        expect: () => status(404),
      },
      {
        label: 'a token that tries an injection',
        path: `/api/calendar/${encodeURIComponent("' OR '1'='1")}`,
        expect: () => status(404),
      },
    ],
  },
  {
    route: '/api/calendar/bde/[token]',
    probes: [
      // The shared link is off on a fresh platform: whatever the token, there is nothing behind it.
      {
        label: 'a token while the shared link is off',
        path: `/api/calendar/bde/${'B'.repeat(43)}`,
        expect: () => status(404),
      },
      {
        label: 'a token of the wrong shape',
        path: '/api/calendar/bde/short',
        expect: () => status(404),
      },
    ],
  },
];

/**
 * The actions written inside a component, by file: each is an entry point of its own (a crafted request can call
 * it), so each is counted. They only hand over to an exported action (checked by `coverage.test.ts`), which the
 * action matrix plays. A new one fails the test until it is declared here.
 */
export const INLINE_ACTIONS: Readonly<Record<string, number>> = {
  'src/app/[locale]/(app)/events/[id]/page.tsx': 15,
  'src/app/[locale]/(app)/events/intra/[id]/page.tsx': 4,
  'src/app/[locale]/(app)/events/review/page.tsx': 2,
  'src/app/[locale]/(app)/events/shared-calendar/page.tsx': 3,
  'src/app/[locale]/(app)/members/page.tsx': 1,
  'src/app/[locale]/(app)/profile/page.tsx': 1,
  'src/app/[locale]/page.tsx': 1,
  'src/app/[locale]/identifiers/page.tsx': 1,
  'src/app/[locale]/pending/page.tsx': 1,
  'src/components/mention-ids/mention-ids-gate.tsx': 1,
  'src/components/dev/impersonation-banner.tsx': 1,
  'src/components/layout/user-menu.tsx': 1,
};
