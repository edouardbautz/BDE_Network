import { describe, expect, it } from 'vitest';
import { buildNavItems, type NavFacts } from './navigation';

/** What each person finds in the menu. Never more than four entries, and nothing they may open is out of reach. */

const t = (key: string, values?: { count: number }) => (values ? `${key}:${values.count}` : key);
const nothing: NavFacts = {
  events: false,
  proposals: null,
  intra: null,
  requests: null,
  roles: false,
  notifications: false,
  settings: false,
};
const menu = (facts: Partial<NavFacts>) => buildNavItems({ ...nothing, ...facts }, t);
const ids = (facts: Partial<NavFacts>) => menu(facts).map((item) => item.id);
const reachable = (facts: Partial<NavFacts>) =>
  menu(facts).flatMap((item) => [
    item.href,
    ...(item.tabs ?? []).map((tab) => tab.href),
    ...(item.also ?? []),
  ]);

const everything: NavFacts = {
  events: true,
  proposals: 2,
  intra: 1,
  requests: 3,
  roles: true,
  notifications: true,
  settings: true,
};

describe('the menu', () => {
  it('has four entries at most, for the person who may open everything', () => {
    expect(ids(everything)).toEqual(['dashboard', 'events', 'members', 'settings']);
  });

  it.each<[string, Partial<NavFacts>, string[]]>([
    ['a member', { events: true }, ['dashboard', 'events']],
    ['a member while the events are off', {}, ['dashboard']],
    ['a validator', { events: true, proposals: 0 }, ['dashboard', 'events']],
    ['the staff, who sees the intra and nothing else', { intra: 2 }, ['dashboard', 'eventsIntra']],
    [
      'somebody who only edits the roles',
      { events: true, roles: true },
      ['dashboard', 'events', 'roles'],
    ],
    ['somebody who only answers requests', { requests: 1 }, ['dashboard', 'members']],
    [
      'somebody who writes the notifications',
      { notifications: true },
      ['dashboard', 'notifications'],
    ],
    [
      'the Admin role',
      { ...everything, settings: false },
      ['dashboard', 'events', 'members', 'notifications'],
    ],
  ])('of %s', (_who, facts, expected) => {
    expect(ids(facts)).toEqual(expected);
  });

  // The rule that matters: a page that leaves the menu must still be offered somewhere in it.
  it.each<[keyof NavFacts, string]>([
    ['events', '/events'],
    ['proposals', '/events/review'],
    ['intra', '/events/intra'],
    ['requests', '/members'],
    ['roles', '/roles'],
    ['notifications', '/notifications'],
    ['settings', '/settings'],
  ])('leads whoever has "%s" to %s, alone or with everything else', (fact, href) => {
    const alone = { events: fact === 'proposals', [fact]: everything[fact] };
    expect(reachable(alone)).toContain(href);
    expect(reachable(everything)).toContain(href);
    expect(reachable({ ...everything, [fact]: nothing[fact], settings: false })).not.toContain(
      href,
    );
  });

  it('adds up what waits in the pages of an entry, and says each in words', () => {
    const events = menu(everything).find((item) => item.id === 'events');
    expect(events).toMatchObject({
      badge: 3,
      badgeLabel: 'eventsReviewCount:2, eventsIntraCount:1',
    });
    expect(menu({ requests: 3 })[1]).toMatchObject({ badge: 3, badgeLabel: 'membersCount:3' });
  });

  it('says nothing of a page where nothing waits', () => {
    expect(menu({ events: true, proposals: 0, intra: 1 })[1]).toMatchObject({
      badge: 1,
      badgeLabel: 'eventsIntraCount:1',
    });
  });

  it('has no tabs for a section of one page', () => {
    expect(menu({ events: true })[1]?.tabs).toBeUndefined();
    expect(menu({ requests: 0 })[1]?.tabs).toBeUndefined();
    expect(menu({ requests: 0, roles: true })[1]?.tabs).toHaveLength(2);
  });
});

it('names the sendings after the form when the staff has its own, and counts what is left to send', () => {
  const tab = (byForm: boolean) =>
    menu({ ...everything, byForm })
      .flatMap((item) => item.tabs ?? [])
      .find(({ href }) => href === '/events/intra');
  expect(tab(true)?.label).not.toBe(tab(false)?.label);
  expect(tab(true)?.badge).toBe(everything.intra);
});
