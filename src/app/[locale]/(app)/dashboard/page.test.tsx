import type { ReactNode } from 'react';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * The dashboard tells an OWNER when 42 refuses the platform's application, with the way to the settings. Nobody
 * else: a member cannot fix it, and must not even cause the check (it is a request to 42).
 */

const mocks = vi.hoisted(() => ({
  session: vi.fn(),
  credentials: vi.fn(),
  updatesCheck: true,
  eventsAccess: vi.fn(),
  upcoming: vi.fn(),
  waiting: { count: 0, oldest: null as Date | null },
  requests: [] as string[],
  proposals: [] as { title: string }[],
  account: { hidden: false, hasCalendarLink: true },
  owner: {
    hasIdentity: true,
    hasRole: true,
    hasMember: true,
    hasChannel: true,
    hasEvent: true as boolean | null,
  },
  linked: true,
  intra: null as null | { canPublish: boolean; canRequest: boolean },
  toDo: 0,
}));

vi.mock('next-intl/server', () => ({
  getTranslations: async () =>
    Object.assign(
      (key: string, values?: Record<string, unknown>) =>
        values ? `${key} ${JSON.stringify(values)}` : key,
      { rich: (key: string) => key },
    ),
  getLocale: async () => 'fr',
}));
vi.mock('@/i18n/navigation', () => ({
  Link: ({ href, children }: { href: string; children?: ReactNode }) => (
    <a href={href}>{children}</a>
  ),
}));
vi.mock('@/lib/auth/require-session', () => ({ requireApprovedSession: mocks.session }));
vi.mock('@/lib/auth/oauth-check', () => ({ checkFortyTwoCredentials: mocks.credentials }));
vi.mock('@/config', () => ({
  getConfig: () => ({
    modules: { enabled: [] },
    bde: { timezone: 'Europe/Paris' },
    updates: { check: mocks.updatesCheck },
  }),
}));
vi.mock('@/components/updates/update-banner', () => ({
  // a client component that asks the network: its own test is next to it
  UpdateBanner: ({ enabled }: { enabled: boolean }) => (
    <div>update banner, enabled: {String(enabled)}</div>
  ),
}));
vi.mock('@/components/settings/oauth-rejected-alert', () => ({
  // an async Server Component cannot be rendered inside another by Testing Library: its own test is next to it
  OAuthRejectedAlert: ({ withLink }: { withLink?: boolean }) => (
    <div role="alert">{withLink ? 'rejected, with link' : 'rejected'}</div>
  ),
}));
vi.mock('@/lib/events/access', () => ({
  getEventsAccess: () => mocks.eventsAccess(),
  getIntraAccess: async () => mocks.intra,
  isEventsModuleEnabled: () => true,
}));
vi.mock('@/lib/events/categories', () => ({ getCategories: () => [] }));
vi.mock('@/lib/events/queries', () => ({
  listUpcomingOccurrences: (...args: unknown[]) => mocks.upcoming(...args),
  waitingProposals: async () => mocks.waiting,
  listOwnProposals: async () => mocks.proposals,
}));
vi.mock('@/lib/events/intra-queries', () => ({ countIntraToDo: async () => mocks.toDo }));
vi.mock('@/lib/home/queries', () => ({
  accountSteps: async () => mocks.account,
  ownerFacts: async () => mocks.owner,
  hasLinkedChannel: () => mocks.linked,
  listAccessRequests: async () => mocks.requests,
}));
vi.mock('./actions', () => ({ hideHomeSteps: vi.fn() }));
vi.mock('@/components/dashboard/to-do-card', () => ({
  ToDoCard: ({
    items,
  }: {
    items: { id: string; href: string; title: string; detail: string }[];
  }) => (
    <ul aria-label="to do">
      {items.map((item) => (
        <li key={item.id}>
          {item.id} {item.href} {item.title} {item.detail}
        </li>
      ))}
    </ul>
  ),
}));
vi.mock('@/components/dashboard/proposals-card', () => ({
  ProposalsCard: ({ proposals }: { proposals: { title: string }[] }) => (
    <section>own proposals: {proposals.map((p) => p.title).join(', ')}</section>
  ),
}));
vi.mock('@/components/dashboard/steps-card', () => ({
  StepsCard: ({ steps }: { steps: { id: string; done: boolean }[] }) => (
    <section>steps: {steps.map((s) => `${s.id}${s.done ? '+' : '-'}`).join(' ')}</section>
  ),
}));
vi.mock('@/components/dashboard/intra-to-do-card', () => ({
  IntraToDoCard: ({ count }: { count: number }) => <section>on the intra: {count}</section>,
}));
// Async Server Components cannot be rendered inside another by Testing Library: each has its own test (or is a stand-in here).
vi.mock('@/components/dashboard/next-event-card', () => ({
  NextEventCard: ({ occurrence }: { occurrence: { title: string } }) => (
    <article>next event: {occurrence.title}</article>
  ),
}));
vi.mock('@/components/dashboard/upcoming-list', () => ({
  UpcomingList: ({ occurrences }: { occurrences: { title: string }[] }) => (
    <section>upcoming: {occurrences.map((o) => o.title).join(', ') || 'none'}</section>
  ),
}));
vi.mock('@/components/dashboard/account-card', () => ({
  AccountCard: ({ name, roleLabel }: { name: string; roleLabel: string }) => (
    <section>
      account: {name} / {roleLabel}
    </section>
  ),
}));
vi.mock('@/components/layout/page-header', () => ({
  PageHeader: ({
    eyebrow,
    title,
    actions,
  }: {
    eyebrow: string;
    title: string;
    actions?: ReactNode;
  }) => (
    <header>
      <p>{eyebrow}</p>
      <h1>{title}</h1>
      {actions}
    </header>
  ),
}));
vi.mock('@/lib/account-label', () => ({ accountLabel: () => 'label' }));

const { default: DashboardPage } = await import('./page');

const user = (status: 'OWNER' | 'MEMBER') => ({
  requiredIds: [] as string[],
  user: {
    login: 'alice',
    name: 'Alice',
    campus: 'Nice',
    image: null,
    status,
    permissions: ['members.manage'],
    holdsAll: status === 'OWNER',
  },
});

beforeEach(() => {
  vi.clearAllMocks();
  mocks.credentials.mockResolvedValue('rejected');
  mocks.updatesCheck = true;
  mocks.eventsAccess.mockResolvedValue(null);
  mocks.upcoming.mockResolvedValue([]);
  mocks.waiting = { count: 0, oldest: null };
  mocks.requests = [];
  mocks.proposals = [];
  mocks.account = { hidden: false, hasCalendarLink: true };
  Object.assign(mocks.owner, {
    hasIdentity: true,
    hasRole: true,
    hasMember: true,
    hasChannel: true,
    hasEvent: true,
  });
  mocks.linked = true;
  mocks.intra = null;
  mocks.toDo = 0;
});
afterEach(cleanup);

describe('DashboardPage, when 42 refuses the application', () => {
  it('tells an owner, with the way to the settings', async () => {
    mocks.session.mockResolvedValue(user('OWNER'));
    render(await DashboardPage());
    expect(screen.getByRole('alert')).toHaveTextContent('rejected, with link');
  });

  it('tells a member nothing, and does not even ask 42', async () => {
    mocks.session.mockResolvedValue(user('MEMBER'));
    render(await DashboardPage());
    expect(screen.queryByRole('alert')).toBeNull();
    expect(mocks.credentials).not.toHaveBeenCalled();
  });

  it('says nothing to an owner while 42 accepts it', async () => {
    mocks.credentials.mockResolvedValue('valid');
    mocks.session.mockResolvedValue(user('OWNER'));
    render(await DashboardPage());
    expect(screen.queryByRole('alert')).toBeNull();
  });
});

describe('DashboardPage, the notice of a new version', () => {
  it('is for an owner, who is told whether the check is on', async () => {
    mocks.session.mockResolvedValue(user('OWNER'));
    const { unmount } = render(await DashboardPage());
    expect(screen.getByText('update banner, enabled: true')).toBeInTheDocument();
    unmount();
    mocks.updatesCheck = false;
    render(await DashboardPage());
    expect(screen.getByText('update banner, enabled: false')).toBeInTheDocument();
  });

  it('is not for a member', async () => {
    mocks.session.mockResolvedValue(user('MEMBER'));
    render(await DashboardPage());
    expect(screen.queryByText(/update banner/)).toBeNull();
  });
});

const occurrence = (title: string, id: string) => ({
  key: id,
  eventId: id,
  title,
  start: new Date('2026-10-23T16:00:00Z'),
  end: new Date('2026-10-23T18:00:00Z'),
  originalStart: new Date('2026-10-23T16:00:00Z'),
  categoryKey: 'soiree',
  location: null,
  assignees: [],
});

describe('DashboardPage, its content', () => {
  it('greets by first name, above the date', async () => {
    mocks.session.mockResolvedValue({
      requiredIds: [],
      user: { ...user('MEMBER').user, name: 'Alice Martin' },
    });
    render(await DashboardPage());
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(
      'greeting {"name":"Alice"}',
    );
  });

  it('fills the accent card with the next event and lists the others under it', async () => {
    mocks.session.mockResolvedValue(user('MEMBER'));
    mocks.eventsAccess.mockResolvedValue({ canCreate: true });
    mocks.upcoming.mockResolvedValue([
      occurrence('Soirée jeux', 'a'),
      occurrence('Tournoi', 'b'),
      occurrence('Repas', 'c'),
    ]);
    render(await DashboardPage());
    expect(screen.getByText('next event: Soirée jeux')).toBeInTheDocument();
    expect(screen.getByText('upcoming: Tournoi, Repas')).toBeInTheDocument();
  });

  it('has no accent card, and so no second accent, when nothing is coming', async () => {
    mocks.session.mockResolvedValue(user('MEMBER'));
    mocks.eventsAccess.mockResolvedValue({ canCreate: true });
    render(await DashboardPage());
    expect(screen.queryByText(/next event:/)).toBeNull();
    expect(screen.getByText('upcoming: none')).toBeInTheDocument();
  });

  it('puts the one main action in the header, for whoever may create an event', async () => {
    mocks.session.mockResolvedValue(user('MEMBER'));
    mocks.eventsAccess.mockResolvedValue({ canCreate: true, canValidate: true });
    render(await DashboardPage());
    expect(screen.getByRole('link', { name: 'new' })).toHaveAttribute('href', '/events/new');
    cleanup();
    // somebody who only proposes is told so by the button
    mocks.eventsAccess.mockResolvedValue({ canCreate: true, canValidate: false });
    render(await DashboardPage());
    expect(screen.getByRole('link', { name: 'propose' })).toHaveAttribute('href', '/events/new');
    cleanup();
    mocks.eventsAccess.mockResolvedValue({ canCreate: false });
    render(await DashboardPage());
    expect(screen.queryByRole('link', { name: 'new' })).toBeNull();
  });

  it('has the account card only for whoever sees no event: the menu has the profile of the others', async () => {
    mocks.session.mockResolvedValue(user('MEMBER'));
    mocks.eventsAccess.mockResolvedValue({ canCreate: false });
    render(await DashboardPage());
    expect(screen.queryByText(/^account:/)).toBeNull();
  });

  it('shows the account with the role it is held under', async () => {
    mocks.session.mockResolvedValue(user('MEMBER'));
    render(await DashboardPage());
    expect(screen.getByText('account: Alice / label')).toBeInTheDocument();
  });
});

describe('DashboardPage, the sentence that says what one can do here', () => {
  const member = (permissions: string[]) => ({
    requiredIds: [],
    user: { ...user('MEMBER').user, permissions },
  });

  it('follows the rights of the person', async () => {
    const seen = async () => {
      render(await DashboardPage());
      const text = screen.getByText(/^intro\./).textContent;
      cleanup();
      return text;
    };
    mocks.session.mockResolvedValue(user('OWNER'));
    expect(await seen()).toBe('intro.owner');

    mocks.session.mockResolvedValue(member([]));
    expect(await seen()).toBe('intro.nothing');
    mocks.eventsAccess.mockResolvedValue({ canCreate: false, canValidate: false });
    expect(await seen()).toBe('intro.reader');
    mocks.eventsAccess.mockResolvedValue({ canCreate: true, canValidate: false });
    expect(await seen()).toBe('intro.proposer');
    mocks.eventsAccess.mockResolvedValue({ canCreate: true, canValidate: true });
    expect(await seen()).toBe('intro.validator');

    mocks.eventsAccess.mockResolvedValue(null);
    mocks.session.mockResolvedValue(member(['members.manage']));
    expect(await seen()).toBe('intro.members');
    // a right that opens a page of the menu: never "your role opens no page"
    mocks.session.mockResolvedValue(member(['roles.manage']));
    expect(await seen()).toBe('intro.menu');
    mocks.session.mockResolvedValue(member(['notifications.templates']));
    expect(await seen()).toBe('intro.menu');
  });

  it('gives the staff of the school what it came for, in the middle of the page', async () => {
    mocks.session.mockResolvedValue(member(['events.intra_publish']));
    mocks.intra = { canPublish: true, canRequest: false };
    mocks.toDo = 3;
    render(await DashboardPage());
    expect(screen.getByText('intro.staff')).toBeInTheDocument();
    expect(screen.getByText('on the intra: 3')).toBeInTheDocument();
  });

  it('keeps that card for the staff: a validator has the calendar there', async () => {
    mocks.session.mockResolvedValue(user('OWNER'));
    mocks.eventsAccess.mockResolvedValue({ canCreate: true, canValidate: true });
    mocks.intra = { canPublish: true, canRequest: true };
    render(await DashboardPage());
    expect(screen.queryByText(/on the intra/)).toBeNull();
  });
});

describe('DashboardPage, what waits for an answer', () => {
  const items = () => screen.getAllByRole('listitem').map((item) => item.textContent);

  it('gathers the proposals, the access requests and the intra for whoever answers them, and counts them in the sentence', async () => {
    mocks.session.mockResolvedValue(user('OWNER'));
    mocks.eventsAccess.mockResolvedValue({ canCreate: true, canValidate: true });
    mocks.intra = { canPublish: true, canRequest: true };
    mocks.toDo = 2;
    mocks.waiting = { count: 3, oldest: new Date(Date.now() - 2 * 86_400_000) };
    mocks.requests = ['Priya', 'Noé', 'Zoé'];
    render(await DashboardPage());
    expect(items()).toEqual([
      'proposals /events/review toDo.proposals.title {"count":3} toDo.proposals.detail {"count":3,"days":2}',
      'access /members toDo.access.title {"count":3} toDo.access.detail {"names":"Priya, Noé","others":1}',
      'intra /events/intra toDo.intra.title {"count":2} toDo.intra.detail',
    ]);
    expect(screen.getByText('intro.waiting {"count":3}')).toBeInTheDocument();
  });

  it('tells nobody what they cannot answer', async () => {
    mocks.session.mockResolvedValue({
      requiredIds: [],
      user: { ...user('MEMBER').user, permissions: [] },
    });
    mocks.eventsAccess.mockResolvedValue({ canCreate: true, canValidate: false });
    mocks.waiting = { count: 3, oldest: null };
    mocks.requests = ['Priya'];
    mocks.toDo = 2;
    render(await DashboardPage());
    expect(screen.queryByRole('list', { name: 'to do' })).toBeNull();
    expect(screen.getByText('intro.proposer')).toBeInTheDocument();
  });

  it('shows somebody who proposes where their proposals stand, and not to a validator', async () => {
    mocks.session.mockResolvedValue(user('MEMBER'));
    mocks.proposals = [{ title: 'Tournoi' }];
    mocks.eventsAccess.mockResolvedValue({ canCreate: true, canValidate: false });
    render(await DashboardPage());
    expect(screen.getByText('own proposals: Tournoi')).toBeInTheDocument();
    cleanup();
    mocks.eventsAccess.mockResolvedValue({ canCreate: true, canValidate: true });
    render(await DashboardPage());
    expect(screen.queryByText(/own proposals/)).toBeNull();
  });
});

describe('DashboardPage, the first steps', () => {
  const steps = () => screen.queryByText(/^steps:/)?.textContent;

  it('are those of the owner until the last one is done, with a word on the messages nobody receives', async () => {
    mocks.session.mockResolvedValue(user('OWNER'));
    mocks.eventsAccess.mockResolvedValue({ canCreate: true, canValidate: true });
    mocks.owner.hasChannel = false;
    mocks.linked = false;
    render(await DashboardPage());
    expect(steps()).toBe('steps: identity+ role+ member+ channel- event+');
    expect(screen.getByRole('listitem')).toHaveTextContent('channel /notifications');
    // advice is not something that waits for an answer
    expect(screen.getByText('intro.owner')).toBeInTheDocument();
    cleanup();
    mocks.owner.hasChannel = true;
    mocks.linked = true;
    render(await DashboardPage());
    expect(steps()).toBeUndefined();
  });

  it('are those of a member until they opened their calendar link', async () => {
    mocks.session.mockResolvedValue({ ...user('MEMBER'), requiredIds: ['discord'] });
    mocks.eventsAccess.mockResolvedValue({ canCreate: false, canValidate: false });
    mocks.account.hasCalendarLink = false;
    render(await DashboardPage());
    expect(steps()).toBe('steps: approved+ ids+ calendar-');
    expect(screen.getByText('intro.newcomer')).toBeInTheDocument();
    cleanup();
    mocks.account.hasCalendarLink = true;
    render(await DashboardPage());
    expect(steps()).toBeUndefined();
    expect(screen.getByText('intro.reader')).toBeInTheDocument();
  });

  it('stay hidden for whoever hid them, the word on the messages too', async () => {
    mocks.session.mockResolvedValue(user('OWNER'));
    mocks.owner.hasChannel = false;
    mocks.linked = false;
    mocks.account.hidden = true;
    render(await DashboardPage());
    expect(steps()).toBeUndefined();
    expect(screen.queryByRole('list', { name: 'to do' })).toBeNull();
  });
});
