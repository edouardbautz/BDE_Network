import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Session } from 'next-auth';
import type { NavTab } from '@/components/layout/app-shell';
import { sessionFor, type AccountKind } from '@/test/session-fixtures';

/**
 * The (app) layout is the first gate every /dashboard, /members and
 * /audit-log request passes through. Proves it turns away anonymous and
 * PENDING requests before any page-specific code (or data query) runs.
 */

const { RedirectSignal } = vi.hoisted(() => {
  class RedirectSignal extends Error {
    constructor(public href: string) {
      super(`REDIRECT:${href}`);
    }
  }
  return { RedirectSignal };
});

vi.mock('@/lib/auth', () => ({ auth: vi.fn() }));
vi.mock('@/lib/health', () => ({ isDatabaseReachable: vi.fn(async () => true) }));
vi.mock('@/i18n/navigation', () => ({
  redirect: vi.fn((opts: { href: string }) => {
    throw new RedirectSignal(opts.href);
  }),
}));
vi.mock('next-intl/server', () => ({
  getTranslations: vi.fn(
    async () => (key: string, values?: { count?: number }) =>
      values?.count === undefined ? key : `${key}:${values.count}`,
  ),
}));
// The events are turned on here, whatever the configuration file of the folder says.
vi.mock('@/config', async (importOriginal) => {
  const { getConfig, ...rest } = await importOriginal<typeof import('@/config')>();
  return {
    ...rest,
    getConfig: () => ({ ...getConfig(), modules: { enabled: ['events'] } }),
  };
});
const counts = vi.hoisted(() => ({ proposals: 0, requests: 0, intra: 0 }));
// Like the real one: what is not asked for is null.
vi.mock('@/lib/home/waiting', () => ({
  waitingFor: vi.fn(async (proposals: boolean, requests: boolean, intra: boolean) => ({
    proposals: proposals ? { count: counts.proposals, oldest: null } : null,
    requests: requests ? counts.requests : null,
    intra: intra ? counts.intra : null,
  })),
}));
// The platform of these tests does not publish on the intra, unless a test says so.
vi.mock('@/lib/events/access', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/events/access')>()),
  getIntraAccess: vi.fn(async () => null),
}));

const { auth } = await import('@/lib/auth');
const { redirect } = await import('@/i18n/navigation');
const { isDatabaseReachable } = await import('@/lib/health');
const { waitingFor } = await import('@/lib/home/waiting');
const { getIntraAccess } = await import('@/lib/events/access');
const { default: AppLayout } = await import('./layout');
const { memberWith } = await import('@/test/session-fixtures');

// NextAuth's `auth` export is overloaded (plain call / middleware / route
// wrapper) — pin it to the plain-call signature so `vi.mocked` doesn't
// resolve to an unrelated overload.
const mockAuth = vi.mocked(auth as () => Promise<Session | null>);

function callLayout() {
  return AppLayout({ children: null, params: Promise.resolve({ locale: 'fr' }) });
}

beforeEach(() => {
  vi.clearAllMocks();
  Object.assign(counts, { proposals: 0, requests: 0, intra: 0 });
});

describe('(app) layout — the shared gate for /dashboard, /members, /audit-log', () => {
  it('redirects anonymous visitors to the login page', async () => {
    mockAuth.mockResolvedValue(null);

    await expect(callLayout()).rejects.toThrow(RedirectSignal);

    expect(redirect).toHaveBeenCalledWith(expect.objectContaining({ href: '/' }));
  });

  // With the database down Auth.js reports no session for everyone, signed in or not.
  it('shows the "service unavailable" page, not the login page, when the database is down', async () => {
    mockAuth.mockResolvedValue(null);
    vi.mocked(isDatabaseReachable).mockResolvedValueOnce(false);

    await expect(callLayout()).rejects.toThrow(RedirectSignal);

    expect(redirect).toHaveBeenCalledWith(expect.objectContaining({ href: '/unavailable' }));
  });

  it('redirects a PENDING user to the waiting page', async () => {
    mockAuth.mockResolvedValue(sessionFor('PENDING'));

    await expect(callLayout()).rejects.toThrow(RedirectSignal);

    expect(redirect).toHaveBeenCalledWith(expect.objectContaining({ href: '/pending' }));
  });

  it.each<AccountKind>(['MEMBER', 'ADMIN', 'OWNER'])(
    'lets a %s user through to the app shell',
    async (kind) => {
      mockAuth.mockResolvedValue(sessionFor(kind));

      await expect(callLayout()).resolves.toBeTruthy();

      expect(redirect).not.toHaveBeenCalled();
    },
  );
});

/** The shell the layout draws, next to the tutorial. */
const callShell = async () => {
  const drawn = (await callLayout()) as unknown as { props: { children: unknown[] } };
  return drawn.props.children.at(-1);
};

describe('(app) layout — the menu entry of the settings', () => {
  const navIds = async () => {
    const shell = (await callShell()) as { props: { navItems: { id: string }[] } };
    return shell.props.navItems.map((item) => item.id);
  };

  it('is offered to an owner', async () => {
    mockAuth.mockResolvedValue(sessionFor('OWNER'));
    expect(await navIds()).toContain('settings');
  });

  // An admin holds every permission, and still is not an owner: the settings decide who may do anything at all.
  it.each<AccountKind>(['ADMIN', 'MEMBER'])('is not offered to a %s', async (kind) => {
    mockAuth.mockResolvedValue(sessionFor(kind));
    expect(await navIds()).not.toContain('settings');
  });
});

type Item = NavTab & { id: string; tabs?: NavTab[] };
/** What the menu offers at an address: an entry, or the tab of one. */
const offered = async (href: string) => {
  const shell = (await callShell()) as { props: { navItems: Item[] } };
  return shell.props.navItems
    .flatMap<NavTab>((item) => item.tabs ?? [item])
    .find((page) => page.href === href);
};

describe('(app) layout — the counter of the people asking for access', () => {
  it('is for whoever answers them', async () => {
    counts.requests = 2;
    mockAuth.mockResolvedValue(memberWith(['members.manage']));
    expect(await offered('/members')).toMatchObject({ badge: 2, badgeLabel: 'membersCount:2' });
  });

  it('is not read for the others', async () => {
    mockAuth.mockResolvedValue(memberWith(['events.view', 'roles.manage']));
    expect(await offered('/members')).toBeUndefined();
    expect(waitingFor).toHaveBeenCalledWith(false, false, false, false);
  });
});

describe('(app) layout — the round button of a phone', () => {
  const action = async (permissions: string[]) => {
    mockAuth.mockResolvedValue(memberWith(permissions));
    return ((await callShell()) as { props: { createAction: unknown } }).props.createAction;
  };

  it('opens the form of an event for whoever can create one, and is not there for the others', async () => {
    expect(await action(['events.propose'])).toMatchObject({ href: '/events/new' });
    expect(await action(['events.validate'])).toMatchObject({ href: '/events/new' });
    expect(await action(['events.view'])).toBeNull();
  });
});

describe('(app) layout — the entry that counts the proposals to validate', () => {
  const entry = () => offered('/events/review');

  it('is offered to somebody who can validate events, with how many wait', async () => {
    counts.proposals = 3;
    mockAuth.mockResolvedValue(memberWith(['events.validate']));
    expect(await entry()).toMatchObject({
      href: '/events/review',
      badge: 3,
      badgeLabel: 'eventsReviewCount:3',
    });
  });

  it('is offered to an admin and an owner, who hold every permission', async () => {
    for (const kind of ['ADMIN', 'OWNER'] as const) {
      mockAuth.mockResolvedValue(sessionFor(kind));
      expect(await entry()).toBeDefined();
    }
  });

  // Somebody who only proposes cannot answer: no entry, and no query for a count they will not see.
  it.each<[string, string[]]>([
    ['who only proposes', ['events.propose']],
    ['who only views', ['events.view']],
    ['of another module', ['members.manage']],
  ])('is not offered to a member %s, and nothing is counted', async (_label, permissions) => {
    mockAuth.mockResolvedValue(memberWith(permissions));
    expect(await entry()).toBeUndefined();
    expect(waitingFor).toHaveBeenCalledWith(
      false,
      permissions.includes('members.manage'),
      false,
      false,
    );
  });
});

describe('(app) layout — the entry that counts what the staff has to publish on the intra', () => {
  const entry = () => offered('/events/intra');
  const access = (canPublish: boolean) =>
    ({ canPublish, canRequest: false, canSend: false }) as Awaited<
      ReturnType<typeof getIntraAccess>
    >;

  it('is offered to the staff, with how many requests wait', async () => {
    mockAuth.mockResolvedValue(memberWith(['events.intra_publish']));
    vi.mocked(getIntraAccess).mockResolvedValue(access(true));
    counts.intra = 4;
    expect(await entry()).toMatchObject({
      href: '/events/intra',
      badge: 4,
      badgeLabel: 'eventsIntraCount:4',
    });
  });

  it('is offered to somebody who only follows, with no count and no query for one', async () => {
    mockAuth.mockResolvedValue(memberWith(['events.intra_view']));
    vi.mocked(getIntraAccess).mockResolvedValue(access(false));
    expect(await entry()).toMatchObject({ href: '/events/intra', badge: 0 });
    expect(vi.mocked(waitingFor).mock.calls[0]?.[2]).toBe(false);
  });

  it('is not offered when the platform does not publish on the intra, or to somebody with no right to it', async () => {
    mockAuth.mockResolvedValue(sessionFor('OWNER'));
    vi.mocked(getIntraAccess).mockResolvedValue(null);
    expect(await entry()).toBeUndefined();
    expect(vi.mocked(waitingFor).mock.calls[0]?.[2]).toBe(false);
  });

  it('does not make the staff see the calendar: the entry of the intra is there, the one of the events is not', async () => {
    mockAuth.mockResolvedValue(memberWith(['events.intra_publish']));
    vi.mocked(getIntraAccess).mockResolvedValue(access(true));
    const shell = (await callShell()) as { props: { navItems: { id: string }[] } };
    const ids = shell.props.navItems.map((item) => item.id);
    expect(ids).toContain('eventsIntra');
    expect(ids).not.toContain('events');
    expect(ids).not.toContain('members');
  });
});

describe('(app) layout — an id the BDE needs is missing', () => {
  const withoutIds = (session: Session) => {
    session.user.discordUserId = null;
    session.user.slackUserId = null;
    return session;
  };

  beforeEach(() => {
    vi.stubEnv('DISCORD_WEBHOOK_URL', 'https://discord.com/api/webhooks/1/a');
  });
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it.each<AccountKind>(['MEMBER', 'ADMIN'])(
    'draws only the window that asks it for a %s, and reads nothing of the platform',
    async (kind) => {
      mockAuth.mockResolvedValue(withoutIds(sessionFor(kind)));
      const result = (await callLayout()) as {
        type: { name: string };
        props: { session: unknown };
      };

      // the gate, not the shell: nothing of the page, the menu or the data is drawn
      expect(result.type.name).toBe('MentionIdsGate');
      expect(redirect).not.toHaveBeenCalled();
      expect(waitingFor).not.toHaveBeenCalled();
    },
  );

  it('draws, for the owner, the settings with a notice or the same window, and nothing of the shell', async () => {
    mockAuth.mockResolvedValue(withoutIds(sessionFor('OWNER')));
    const result = (await callLayout()) as {
      type: { name: string };
      props: { gate: { type: { name: string } }; notice: { type: { name: string } } };
    };
    expect(result.type.name).toBe('OwnerEscapeFrame');
    expect(result.props.gate.type.name).toBe('MentionIdsGate');
    expect(result.props.notice.type.name).toBe('OwnerIdsNotice');
    expect(redirect).not.toHaveBeenCalled();
    expect(waitingFor).not.toHaveBeenCalled();
  });

  it('sends an account that waits for approval to the step that asks it, before the waiting page', async () => {
    mockAuth.mockResolvedValue(withoutIds(sessionFor('PENDING')));
    await expect(callLayout()).rejects.toThrow(RedirectSignal);
    expect(redirect).toHaveBeenCalledWith(expect.objectContaining({ href: '/identifiers' }));
  });

  it('lets the account through to the shell once it has given the id', async () => {
    const session = withoutIds(sessionFor('MEMBER'));
    session.user.discordUserId = '348291047563210241';
    mockAuth.mockResolvedValue(session);
    const result = (await callShell()) as { type: { name: string } };
    expect(result.type.name).toBe('AppShell');
  });

  it('draws the shell when no platform is configured: nothing is asked', async () => {
    vi.unstubAllEnvs();
    vi.stubEnv('DISCORD_WEBHOOK_URL', '');
    mockAuth.mockResolvedValue(withoutIds(sessionFor('OWNER')));
    const result = (await callShell()) as { type: { name: string } };
    expect(result.type.name).toBe('AppShell');
  });
});
