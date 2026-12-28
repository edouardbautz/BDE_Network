'use client';

import type { ReactNode } from 'react';
import { Bell, CalendarDays, House, Plus, Send, Settings, ShieldCheck, Users } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Link, usePathname } from '@/i18n/navigation';
import { initialsOf } from '@/lib/initials';
import { Counter } from './counter';
import { ShellContext } from './shell-context';

/** A page of a section, shown as a tab under its title. */
export interface NavTab {
  href: string;
  label: string;
  /** How many things wait there; nothing when 0 or absent. */
  badge?: number;
  /** What a screen reader says for the counter ("3 proposals to validate"), since the number alone is not enough. */
  badgeLabel?: string;
}

export interface NavItem extends NavTab {
  id: 'dashboard' | 'events' | 'eventsIntra' | 'members' | 'roles' | 'notifications' | 'settings';
  /** What the rail and the tab bar print under the icon: one short word (`label` is the full name of the page). */
  shortLabel: string;
  /** The pages of the section, when it has several. */
  tabs?: NavTab[];
  /** Pages of another address that belong to the entry (the history is a line of the settings). */
  also?: readonly string[];
}

/** What the round button of the tab bar opens: the one thing a person can start from anywhere. */
export interface CreateAction {
  href: string;
  label: string;
}

const NAV_ICONS: Record<NavItem['id'], typeof House> = {
  dashboard: House,
  events: CalendarDays,
  eventsIntra: Send,
  members: Users,
  roles: ShieldCheck,
  notifications: Bell,
  settings: Settings,
};

interface AppShellProps {
  bdeName: string;
  logoPath: string;
  /** The logo is the platform's default mark: the rail shows the initials of the BDE on the accent instead. */
  defaultLogo: boolean;
  navItems: NavItem[];
  /** Null for somebody who can create nothing: no button. */
  createAction: CreateAction | null;
  /** The account menu: an avatar at the foot of the rail, and (as `userMenuMobile`) in the header of a page on a phone. */
  userMenu: ReactNode;
  userMenuMobile: ReactNode;
  footer: ReactNode;
  navLabel: string;
  /** The skip link, first stop of the keyboard: "Skip to the content". */
  skipLabel: string;
  children: ReactNode;
}

/** The mark of the BDE at the head of the rail (spec 5.4): the logo it uploaded, or its initials on the accent. */
function Logo({
  bdeName,
  logoPath,
  defaultLogo,
}: Pick<AppShellProps, 'bdeName' | 'logoPath' | 'defaultLogo'>) {
  return (
    <Link
      href="/dashboard"
      className="bg-accent-fill text-accent-on accent-edge text-body-strong flex size-11.5 shrink-0 items-center justify-center overflow-hidden rounded-md font-extrabold focus-visible:outline-offset-3"
    >
      {defaultLogo ? (
        <span aria-hidden="true">{initialsOf(bdeName)}</span>
      ) : (
        // eslint-disable-next-line @next/next/no-img-element -- the BDE's own logo, served by the platform
        <img src={logoPath} alt="" className="size-full object-cover" />
      )}
      {/* The name is text, not an aria-label: a label that does not contain the visible initials fails WCAG 2.5.3. */}
      <span className="sr-only">{bdeName}</span>
    </Link>
  );
}

/** The entry of the page on screen: its own address, one under it, or one of a page that belongs to it. */
function useActiveItem(items: readonly NavItem[]): NavItem | undefined {
  const pathname = usePathname();
  return items.find((item) =>
    [item.href, ...(item.tabs ?? []).map((tab) => tab.href), ...(item.also ?? [])].some(
      (href) => pathname === href || pathname.startsWith(`${href}/`),
    ),
  );
}

function Rail({
  items,
  label,
  active,
}: {
  items: NavItem[];
  label: string;
  active: NavItem | undefined;
}) {
  return (
    <nav aria-label={label} className="flex flex-col items-center gap-1.5">
      {items.map((item) => {
        const Icon = NAV_ICONS[item.id];
        const isActive = item === active;
        return (
          <Link
            key={item.href}
            href={item.href}
            data-tour={`nav:${item.id}`}
            aria-current={isActive ? 'page' : undefined}
            className={cn(
              'group relative flex w-22 flex-col items-center gap-1 rounded-lg px-0.5 py-2.5 text-center focus-visible:outline-offset-1',
              'transition-colors duration-(--dur-fast) ease-(--ease-standard)',
              isActive ? 'bg-accent-soft hover:bg-accent-soft-hover' : 'hover:bg-hover-on-bg',
            )}
          >
            <Icon
              aria-hidden="true"
              strokeWidth={isActive ? 2.4 : 2}
              className={cn(
                'size-5.75',
                isActive ? 'text-accent-ink' : 'text-muted-foreground group-hover:text-ink',
              )}
            />
            <span
              className={cn(
                'text-micro',
                isActive ? 'text-ink font-extrabold' : 'text-muted-foreground group-hover:text-ink',
              )}
            >
              {item.shortLabel}
            </span>
            {/* After the name in the page, over the corner of the icon on the screen: the name comes first for a screen reader. */}
            <Counter
              badge={item.badge}
              badgeLabel={item.badgeLabel}
              className="absolute top-1.5 left-1/2 ml-2"
            />
          </Link>
        );
      })}
    </nav>
  );
}

/** The bar of a phone: every entry of the menu (there are four at most), and the round button that creates between them. */
function TabBar({
  items,
  label,
  active,
  createAction,
}: {
  items: NavItem[];
  label: string;
  active: NavItem | undefined;
  createAction: CreateAction | null;
}) {
  const middle = Math.min(2, items.length);

  const tab = (item: NavItem) => {
    const Icon = NAV_ICONS[item.id];
    const isActive = item === active;
    return (
      <Link
        key={item.href}
        href={item.href}
        data-tour={`nav:${item.id}`}
        aria-current={isActive ? 'page' : undefined}
        className={cn(
          'relative flex h-14.5 flex-col items-center justify-center gap-0.5 rounded-pill focus-visible:outline-offset-1',
          isActive ? 'text-accent-ink font-extrabold' : 'text-muted-foreground',
        )}
      >
        <Icon aria-hidden="true" strokeWidth={isActive ? 2.4 : 2} className="size-6" />
        <span className="text-micro whitespace-nowrap">{item.shortLabel}</span>
        <Counter
          badge={item.badge}
          badgeLabel={item.badgeLabel}
          className="absolute top-1.5 left-1/2 ml-2"
        />
      </Link>
    );
  };

  return (
    <div className="fixed inset-x-4 bottom-[calc(var(--tabbar-gap)+env(safe-area-inset-bottom))] z-30 sm:hidden">
      <nav
        aria-label={label}
        className="bg-surface elev-2 grid h-(--tabbar-height) auto-cols-fr grid-flow-col items-center rounded-pill px-1"
      >
        {items.slice(0, middle).map(tab)}
        {createAction && (
          <Link
            href={createAction.href}
            data-tour="create"
            className="bg-accent-fill text-accent-on accent-edge mx-auto flex size-13.5 items-center justify-center rounded-pill active:bg-accent-fill-pressed focus-visible:outline-offset-3"
          >
            <Plus aria-hidden="true" className="size-7" />
            <span className="sr-only">{createAction.label}</span>
          </Link>
        )}
        {items.slice(middle).map(tab)}
      </nav>
    </div>
  );
}

export function AppShell({
  bdeName,
  logoPath,
  defaultLogo,
  navItems,
  createAction,
  userMenu,
  userMenuMobile,
  footer,
  navLabel,
  skipLabel,
  children,
}: AppShellProps) {
  const active = useActiveItem(navItems);

  return (
    <ShellContext.Provider
      value={{
        userMenu: userMenuMobile,
        sections: active?.tabs ? { label: active.label, tabs: active.tabs } : null,
      }}
    >
      <div className="bg-bg min-h-screen">
        <a
          href="#main-content"
          className="sr-only focus-visible:not-sr-only focus-visible:fixed focus-visible:top-3 focus-visible:left-3 focus-visible:z-50 focus-visible:rounded-pill focus-visible:bg-accent-fill focus-visible:px-4.5 focus-visible:py-2.5 focus-visible:text-body-strong focus-visible:text-accent-on"
        >
          {skipLabel}
        </a>

        <aside className="bg-bg fixed inset-y-0 left-0 z-20 hidden w-(--rail-width) flex-col items-center py-5.5 sm:flex">
          <Logo bdeName={bdeName} logoPath={logoPath} defaultLogo={defaultLogo} />
          <div className="mt-6 flex min-h-0 flex-1 flex-col overflow-y-auto px-1">
            <Rail items={navItems} label={navLabel} active={active} />
          </div>
          <div className="mt-4">{userMenu}</div>
        </aside>

        <div className="flex min-h-screen flex-col sm:pl-(--rail-width)">
          <main
            id="main-content"
            className="mx-auto w-full max-w-wide flex-1 px-4 pt-1.5 pb-[calc(var(--tabbar-height)+var(--tabbar-gap)+var(--space-9))] sm:px-7 sm:pt-7 sm:pb-8"
          >
            {children}
          </main>
          {footer}
        </div>

        <TabBar items={navItems} label={navLabel} active={active} createAction={createAction} />
      </div>
    </ShellContext.Provider>
  );
}
