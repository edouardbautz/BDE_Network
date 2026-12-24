import type { ReactNode } from 'react';
import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { pathname } = vi.hoisted(() => ({ pathname: { current: '/events' } }));
vi.mock('@/i18n/navigation', () => ({
  usePathname: () => pathname.current,
  Link: ({ href, children, ...rest }: { href: string; children?: ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

const { AppShell } = await import('./app-shell');
const { SectionTabs } = await import('./section-tabs');

type Item = Parameters<typeof AppShell>[0]['navItems'][number];

const items: Item[] = [
  { id: 'dashboard', href: '/dashboard', label: 'Dashboard', shortLabel: 'Home' },
  {
    id: 'events',
    href: '/events',
    label: 'Events',
    shortLabel: 'Events',
    badge: 3,
    badgeLabel: '3 proposals to validate',
    tabs: [
      { href: '/events', label: 'Calendar' },
      {
        href: '/events/review',
        label: 'To validate',
        badge: 3,
        badgeLabel: '3 proposals to validate',
      },
    ],
  },
  {
    id: 'settings',
    href: '/settings',
    label: 'Settings',
    shortLabel: 'Settings',
    also: ['/notifications', '/audit-log'],
  },
];

function renderShell(
  navItems: Item[] = items,
  createAction: { href: string; label: string } | null = null,
  defaultLogo = true,
) {
  render(
    <AppShell
      bdeName="BDE Test"
      logoPath={defaultLogo ? '/logo.svg' : '/api/logo?v=0123456789abcdef'}
      defaultLogo={defaultLogo}
      navItems={navItems}
      createAction={createAction}
      userMenu={<button>rail account</button>}
      userMenuMobile={null}
      footer={null}
      navLabel="Navigation"
      skipLabel="Skip"
    >
      <SectionTabs />
    </AppShell>,
  );
  // The rail and the tab bar are both in the page (the stylesheet shows one of them); the rail comes first.
  const [rail, tabBar] = screen.getAllByRole('navigation', { name: 'Navigation' });
  return Object.assign(within(rail!), { tabBar: within(tabBar!) });
}

beforeEach(() => {
  pathname.current = '/events';
});
afterEach(cleanup);

describe('the menu', () => {
  it('marks the page you are on', () => {
    pathname.current = '/dashboard';
    const nav = renderShell();
    expect(nav.getByRole('link', { name: 'Home' }).getAttribute('aria-current')).toBe('page');
    expect(nav.getByRole('link', { name: /Events/ }).getAttribute('aria-current')).toBeNull();
  });

  it.each([
    ['/events/abc', '/events'],
    ['/events/review', '/events'],
    ['/settings', '/settings'],
    ['/notifications', '/settings'],
    ['/audit-log', '/settings'],
  ])('on %s, marks %s and nothing else', (address, entry) => {
    pathname.current = address;
    const nav = renderShell();
    const current = nav.getAllByRole('link').filter((link) => link.hasAttribute('aria-current'));
    expect(current.map((link) => link.getAttribute('href'))).toEqual([entry]);
  });
});

describe('the counter of an entry', () => {
  it('shows how many things wait, and says it in words to a screen reader', () => {
    const link = renderShell().getByRole('link', { name: /Events/ });
    expect(within(link).getByText('3').getAttribute('aria-hidden')).toBe('true');
    expect(within(link).getByText('3 proposals to validate')).toBeTruthy();
  });

  it.each([[0], [undefined]])('shows nothing when the counter is %s', (badge) => {
    const nav = renderShell(items.map((item) => ({ ...item, badge })));
    const link = nav.getByRole('link', { name: 'Events' });
    expect(link.querySelector('span[aria-hidden]')).toBeNull();
    expect(within(link).queryByText('3 proposals to validate')).toBeNull();
  });
});

describe('the pages of a section', () => {
  const tabs = () => screen.queryByRole('navigation', { name: 'Events' });

  it('are links under the title, the one you are on marked, with what waits in each', () => {
    pathname.current = '/events/review';
    renderShell();
    const links = within(tabs()!).getAllByRole('link');
    expect(links.map((link) => link.getAttribute('href'))).toEqual(['/events', '/events/review']);
    expect(links.map((link) => link.getAttribute('aria-current'))).toEqual([null, 'page']);
    expect(within(links[1]!).getByText('3 proposals to validate')).toBeTruthy();
  });

  it.each(['/events/abc', '/dashboard', '/settings'])('are not drawn on %s', (address) => {
    pathname.current = address;
    renderShell();
    expect(tabs()).toBeNull();
  });

  it('are not drawn for somebody who has only one of them', () => {
    renderShell(items.map((item) => ({ ...item, tabs: undefined })));
    expect(tabs()).toBeNull();
  });
});

describe('the rail', () => {
  it('prints a short word under every icon: an icon never stands alone', () => {
    const nav = renderShell();
    expect(nav.getByRole('link', { name: 'Home' })).toHaveTextContent('Home');
    expect(nav.getByRole('link', { name: /Events/ })).toHaveTextContent('Events');
  });

  it('shows the initials of the BDE on the accent while it has not uploaded a logo, and its logo once it has', () => {
    renderShell(items, null, true);
    const mark = screen.getByRole('link', { name: 'BDE Test' });
    expect(mark).toHaveTextContent('BT');
    // named by text, not by an aria-label that leaves out the initials on screen (WCAG 2.5.3, flagged by axe on every page)
    expect(mark).not.toHaveAttribute('aria-label');
    cleanup();
    renderShell(items, null, false);
    const logo = screen.getByRole('link', { name: 'BDE Test' });
    expect(logo.querySelector('img')).toHaveAttribute('src', '/api/logo?v=0123456789abcdef');
    expect(logo).not.toHaveTextContent('BT');
  });
});

describe('the tab bar of a phone', () => {
  const words = (bar: ReturnType<typeof renderShell>['tabBar']) =>
    bar.getAllByRole('link').map((link) => link.getAttribute('href'));

  it('has every entry of the menu in view, with the button that creates among them', () => {
    const { tabBar } = renderShell(items, { href: '/events/new', label: 'New event' });
    expect(words(tabBar)).toEqual(['/dashboard', '/events', '/events/new', '/settings']);
    // one press: it opens the form, not a sheet that asks again
    expect(tabBar.getByRole('link', { name: 'New event' })).toHaveAttribute('href', '/events/new');
    expect(tabBar.queryByRole('button')).toBeNull();
  });

  it('has no button to create for somebody who cannot', () => {
    const { tabBar } = renderShell();
    expect(words(tabBar)).toEqual(['/dashboard', '/events', '/settings']);
  });
});
