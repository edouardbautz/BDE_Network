import type { NavItem, NavTab } from '@/components/layout/app-shell';

/** What the person may open, with what waits there. Each is decided by the access rules of its page, never here. */
export interface NavFacts {
  events: boolean;
  /** The proposals waiting, for whoever can validate them; null for the others. */
  proposals: number | null;
  /** What is left to announce on the intra, for whoever sees that page; null for the others. */
  intra: number | null;
  /** The staff has a form of its own: that page lists what the members send it. */
  byForm?: boolean;
  /** The people asking for access, for whoever answers them; null for the others. */
  requests: number | null;
  roles: boolean;
  notifications: boolean;
  settings: boolean;
}

type Translate = (key: string, values?: { count: number }) => string;

/**
 * The menu: at most four entries, whatever the person may do. The pages of the same subject are tabs of one entry, whose counter adds theirs
 * up; somebody who may open only one of them (the school's staff, who sees nothing but the intra) has that page itself as the entry. The
 * notifications and the history are lines of the settings for the owner, who has them all; whoever holds the notifications alone has their page.
 */
export function buildNavItems(facts: NavFacts, t: Translate): NavItem[] {
  const items: NavItem[] = [
    { id: 'dashboard', href: '/dashboard', label: t('dashboard'), shortLabel: t('rail.dashboard') },
  ];

  const events: NavTab[] = [];
  if (facts.events) events.push({ href: '/events', label: t('tabs.calendar') });
  if (facts.proposals !== null) {
    events.push({
      href: '/events/review',
      label: t('tabs.eventsReview'),
      badge: facts.proposals,
      badgeLabel: t('eventsReviewCount', { count: facts.proposals }),
    });
  }
  if (facts.intra !== null) {
    events.push({
      href: '/events/intra',
      label: t(facts.byForm ? 'tabs.staffForm' : 'tabs.eventsIntra'),
      badge: facts.intra,
      badgeLabel: t(facts.byForm ? 'staffFormCount' : 'eventsIntraCount', { count: facts.intra }),
    });
  }
  const [onlyEvents] = events;
  if (facts.events) items.push(section('events', events, t));
  else if (onlyEvents) {
    items.push({
      ...onlyEvents,
      id: 'eventsIntra',
      label: t('eventsIntra'),
      shortLabel: t('rail.eventsIntra'),
    });
  }

  const members: NavTab[] = [];
  if (facts.requests !== null) {
    members.push({
      href: '/members',
      label: t('tabs.members'),
      badge: facts.requests,
      badgeLabel: t('membersCount', { count: facts.requests }),
    });
  }
  if (facts.roles) members.push({ href: '/roles', label: t('roles') });
  if (facts.requests !== null) items.push(section('members', members, t));
  else if (facts.roles) {
    items.push({ id: 'roles', href: '/roles', label: t('roles'), shortLabel: t('rail.roles') });
  }

  if (facts.settings) {
    items.push({
      id: 'settings',
      href: '/settings',
      label: t('settings'),
      shortLabel: t('rail.settings'),
      also: ['/notifications', '/audit-log'],
    });
  } else if (facts.notifications) {
    items.push({
      id: 'notifications',
      href: '/notifications',
      label: t('notifications'),
      shortLabel: t('rail.notifications'),
    });
  }
  return items;
}

function section(id: 'events' | 'members', tabs: NavTab[], t: Translate): NavItem {
  const waiting = tabs.filter((tab) => (tab.badge ?? 0) > 0);
  return {
    id,
    href: `/${id}`,
    label: t(id),
    shortLabel: t(`rail.${id}`),
    badge: waiting.reduce((sum, tab) => sum + (tab.badge ?? 0), 0),
    badgeLabel: waiting.map((tab) => tab.badgeLabel).join(', '),
    tabs: tabs.length > 1 ? tabs : undefined,
  };
}
