// @vitest-environment node
import { globSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import en from '../../../messages/en.json';
import fr from '../../../messages/fr.json';
import {
  placeOf,
  sceneHref,
  SCENES,
  scenesOf,
  stepOf,
  trackFor,
  TRACKS,
  type TrackId,
  type TutorialFacts,
} from './tracks';

const tracks = Object.entries(TRACKS) as [TrackId, (typeof TRACKS)[TrackId]][];
const NOTHING: TutorialFacts = {
  isOwner: false,
  canView: false,
  canPropose: false,
  canValidate: false,
  canPublishOnIntra: false,
};

describe('the track of a person', () => {
  it.each<[string, Partial<TutorialFacts>, TrackId | null]>([
    [
      'an owner, whatever they may do besides',
      { isOwner: true, canView: true, canValidate: true },
      'owner',
    ],
    [
      'whoever validates',
      { canView: true, canPropose: true, canValidate: true, canPublishOnIntra: true },
      'validator',
    ],
    ['whoever proposes', { canView: true, canPropose: true }, 'proposer'],
    ['the staff', { canPublishOnIntra: true }, 'staff'],
    ['a member', { canView: true }, 'member'],
    ['nobody: there is nothing to learn', {}, null],
  ])('is the one of %s', (_who, facts, track) => {
    expect(trackFor({ ...NOTHING, ...facts })).toBe(track);
  });

  it.each(tracks)('has 5 to 7 steps (%s)', (_track, steps) => {
    expect(steps.length).toBeGreaterThanOrEqual(5);
    expect(steps.length).toBeLessThanOrEqual(7);
  });

  it('starts, for an owner, with what makes the platform work', () => {
    expect(TRACKS.owner.map(({ key }) => key)).toEqual([
      'settings',
      'notifications',
      'channel',
      'members',
      'roles',
      'createRole',
      'saveRole',
    ]);
  });
});

describe('a step', () => {
  const sources = globSync('src/{app,components}/**/*.tsx')
    .filter((file) => !/\.test\./.test(file))
    .map((file) => readFileSync(file, 'utf8'))
    .join('\n');
  const marks = [
    ...new Set(
      tracks.flatMap(([, steps]) =>
        steps.flatMap(({ target, through, before, done }) => [
          ...target,
          ...(through ? [through] : []),
          ...(before ? [before] : []),
          ...(typeof done === 'object' && 'appears' in done ? [done.appears] : []),
        ]),
      ),
    ),
  ];

  // `nav:events` is written `nav:${item.id}`: the part before the colon is what the source holds
  it.each(marks)('goes for an element that exists: %s', (mark) => {
    const [kind, id] = mark.split(':');
    expect(sources).toMatch(id ? new RegExp(`\`${kind}:\\$\\{`) : new RegExp(`['"]${kind}['"]`));
  });

  it('has its words, short, in both languages, and no word is left over', () => {
    const keys = [...new Set(tracks.flatMap(([, steps]) => steps.map(({ key }) => key)))].sort();
    for (const words of [fr, en]) {
      expect(Object.keys(words.tutorial.steps).sort()).toEqual(keys);
      for (const { what, go } of Object.values(words.tutorial.steps)) {
        expect(what.length, what).toBeLessThanOrEqual(95);
        expect(go.length, go).toBeLessThanOrEqual(65);
      }
    }
  });

  it('names a button by the words that are on it', () => {
    for (const words of [fr, en]) {
      const { steps } = words.tutorial;
      const quoted: [string, string][] = [
        [steps.events.go, words.nav.rail.events],
        [steps.settings.go, words.nav.rail.settings],
        [steps.members.go, words.nav.rail.members],
        [steps.homeNews.go, words.nav.rail.dashboard],
        [steps.account.go, words.nav.profile],
        [steps.formNext.go, words.events.form.steps.next],
        [steps.send.go, words.events.form.submit.PROPOSED],
        [steps.publish.go, words.events.form.submit.CONFIRMED],
        [steps.approve.go, words.events.detail.review.approve],
        [steps.refuse.go, words.events.detail.review.refuse],
        [steps.refuseRequest.go, words.events.intra.detail.refuse],
        [steps.createRole.go, words.roles.page.create],
        [steps.saveRole.go, words.roles.new.submit],
        [steps.copyLink.go, words.profile.calendar.copy],
      ];
      for (const [sentence, label] of quoted) expect(sentence).toContain(label);
    }
  });
});

describe('the training pages', () => {
  it('are each on a track, and only for it', () => {
    expect(new Set(tracks.flatMap(([track]) => [...scenesOf(track)]))).toEqual(new Set(SCENES));
    expect(scenesOf('member')).toEqual(['calendar']);
    expect(scenesOf('owner')).toEqual(['channel', 'role']);
    expect(scenesOf('staff')).toEqual(['intra']);
  });

  it.each(tracks)(
    'are where every action is done: no step of %s acts on a real page',
    (_t, steps) => {
      for (const { key, at, done } of steps)
        if (done !== 'click')
          expect(at?.startsWith('/tutorial/'), `${key} is done on a training page`).toBe(true);
      // whatever starts something for real is led to a training page instead
      for (const { target, opens } of steps)
        if (target.some((name) => ['create', 'create-role'].includes(name)))
          expect(opens).toBeDefined();
    },
  );
});

describe('where a person stands', () => {
  const at = (state: 'NEW' | 'ACTIVE' | 'LATER' | 'DONE', step: number, track: string | null) =>
    stepOf({ state, step, track }, 'proposer');

  it('is where they left', () => {
    expect(at('LATER', 3, 'proposer')).toBe(3);
    expect(at('ACTIVE', 1, 'proposer')).toBe(1);
  });
  it('is the start for another track, once it is finished, and never outside the track', () => {
    expect(at('LATER', 3, 'member')).toBe(0);
    expect(at('DONE', 3, 'proposer')).toBe(0);
    expect(at('ACTIVE', 99, 'proposer')).toBe(TRACKS.proposer.length - 1);
    expect(at('ACTIVE', -1, 'proposer')).toBe(0);
  });
  it('is taken up on the page of the step, or on Home for what is in the menu', () => {
    expect(placeOf(TRACKS.proposer[2])).toBe(sceneHref('event'));
    expect(placeOf(TRACKS.proposer[0])).toBe('/dashboard');
    expect(placeOf(undefined)).toBe('/dashboard');
  });
});
