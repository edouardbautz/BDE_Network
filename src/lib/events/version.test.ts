// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { eventVersion, isEventVersion, type VersionedEvent } from './version';

const base: VersionedEvent = {
  title: 'Soirée jeux',
  description: 'Venez nombreux',
  location: 'Salle B',
  categoryKey: 'party',
  startsAt: new Date('2026-10-12T17:00:00Z'),
  endsAt: new Date('2026-10-12T19:00:00Z'),
  repeat: { freq: 'WEEKLY', interval: 1 },
  recurrenceUntil: new Date('2026-12-01T22:59:00Z'),
  assignees: [{ login: 'bob' }, { login: 'alice' }],
  intraOrganizerLogin: 'alice',
  intraAudience: 'STUDENTS',
  intraMaxPeople: 30,
  intraWaitingList: true,
  intraKind: 'Meet/meet_up',
  intraUnsubscribeHours: 2,
  intraKeywords: ['jeux'],
};

describe('the version of an event', () => {
  it('is a SHA-256, the same for the same event whatever the order of the people and of the keys', () => {
    const version = eventVersion(base);
    expect(isEventVersion(version)).toBe(true);
    expect(eventVersion({ ...base, assignees: [{ login: 'alice' }, { login: 'bob' }] })).toBe(
      version,
    );
    expect(eventVersion({ ...base, repeat: { interval: 1, freq: 'WEEKLY' } })).toBe(version);
    expect(eventVersion({ ...base, startsAt: new Date(base.startsAt) })).toBe(version);
  });

  it.each([
    ['the title', { title: 'Soirée cinéma' }],
    ['the description', { description: 'Venez moins nombreux' }],
    ['the place', { location: 'Salle C' }],
    ['the category', { categoryKey: 'sport' }],
    ['the start', { startsAt: new Date('2026-10-12T17:01:00Z') }],
    ['the end', { endsAt: new Date('2026-10-12T19:01:00Z') }],
    ['the rule', { repeat: { freq: 'WEEKLY', interval: 2 } }],
    ['the end of the series', { recurrenceUntil: new Date('2026-12-08T22:59:00Z') }],
    ['the people in charge', { assignees: [{ login: 'alice' }] }],
    ['the organizer on the intra', { intraOrganizerLogin: 'bob' }],
    ['the audience on the intra', { intraAudience: 'EVERYONE' }],
    ['the maximum', { intraMaxPeople: 31 }],
    ['the waiting list', { intraWaitingList: false }],
    ['the kind', { intraKind: 'Conference' }],
    ['the delay', { intraUnsubscribeHours: 3 }],
    ['the keywords', { intraKeywords: ['jeux', 'cartes'] }],
  ])('changes with %s', (_what, change) => {
    expect(eventVersion({ ...base, ...change })).not.toBe(eventVersion(base));
  });

  it('tells an empty description from none only as the database does (both are "nothing")', () => {
    expect(eventVersion({ ...base, description: null })).toBe(
      eventVersion({ ...base, description: undefined }),
    );
  });

  it('is recognised only when it is 64 hexadecimal characters', () => {
    expect(isEventVersion('a'.repeat(64))).toBe(true);
    for (const bad of [
      '',
      'A'.repeat(64),
      'a'.repeat(63),
      12,
      null,
      undefined,
      `${'a'.repeat(63)}g`,
    ]) {
      expect(isEventVersion(bad)).toBe(false);
    }
  });
});
