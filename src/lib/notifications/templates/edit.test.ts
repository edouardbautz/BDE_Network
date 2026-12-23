import { describe, expect, it } from 'vitest';
import type { ChannelDefaults } from './defaults-shape';
import {
  inheritedAbove,
  mentionedKinds,
  sealed,
  shownFacts,
  shownText,
  subjectFor,
  withAbove,
  withFact,
  withShownText,
} from './edit';
import type { ItemId, TemplateContent } from './types';

const defaults: ChannelDefaults = {
  eyebrow: 'Rappel',
  title: '{title}',
  emoji: '',
  footer: 'Ouvrir',
  button: { label: 'Voir', native: true },
  items: {},
};
const email = { ...defaults, subject: 'Rappel : {title}' };
const order: ItemId[] = ['when', 'where', 'description'];
const sober: TemplateContent = {
  footer: 'Le BDE',
  items: {
    order: 'native',
    list: [
      { id: 'when', enabled: true, emoji: '' },
      { id: 'where', enabled: true, emoji: '' },
    ],
  },
};

describe('the texts of a message', () => {
  it('are its own, else those of the style, else those of the platform', () => {
    expect(shownText({}, 'title', undefined, defaults)).toBe('{title}');
    expect(shownText({}, 'footer', undefined, defaults)).toBe('Ouvrir');
    expect(shownText({}, 'footer', sober, defaults)).toBe('Le BDE');
    expect(shownText({ footer: 'A' }, 'footer', sober, defaults)).toBe('A');
    expect(shownText({}, 'intro', undefined, defaults)).toBe('');
  });

  it('are not stored when they say what they inherit, so that they keep following it', () => {
    expect(withShownText({ footer: 'A' }, 'footer', 'Le BDE', sober, defaults)).toEqual({});
    expect(withShownText({ footer: 'A' }, 'footer', ' ', sober, defaults)).toEqual({});
    expect(withShownText({}, 'footer', 'B ', sober, defaults)).toEqual({ footer: 'B' });
  });

  it('can say no sentence where the style has one', () => {
    const fun = { intro: 'Salut !' };
    expect(withShownText({}, 'intro', '', fun, defaults)).toEqual({ intro: '' });
    expect(withShownText({ intro: '' }, 'intro', 'Salut !', fun, defaults)).toEqual({});
    expect(withShownText({ intro: 'X' }, 'intro', '', undefined, defaults)).toEqual({});
  });

  it('give the e-mail its subject, from the title', () => {
    expect(withShownText({}, 'title', 'Demain : {title}', undefined, defaults, email)).toEqual({
      title: 'Demain : {title}',
      subject: 'Rappel : Demain : {title}',
    });
    const own = { title: 'A', subject: 'Vieil objet' };
    expect(withShownText(own, 'title', '{title}', undefined, defaults, email)).toEqual({});
    expect(withShownText({}, 'title', 'A', undefined, defaults)).toEqual({ title: 'A' });
    // the platform's subject does not hold the platform's title: the title is the subject
    expect(subjectFor('Bienvenue $&', { ...email, title: 'Demande approuvée' })).toBe(
      'Bienvenue $&',
    );
    expect(subjectFor('x'.repeat(200), email)).toBeUndefined();
  });
});

describe('the facts of a message', () => {
  it('are all shown, or those of the style', () => {
    expect(shownFacts({}, undefined, order).every((fact) => fact.shown)).toBe(true);
    expect(shownFacts({}, sober, order).map((fact) => fact.shown)).toEqual([true, true, false]);
  });

  it('are hidden and shown one by one, and nothing is stored when it is what the message inherits', () => {
    const hidden = withFact({}, 'where', false, undefined, order);
    expect(shownFacts(hidden, undefined, order).map((fact) => fact.shown)).toEqual([
      true,
      false,
      true,
    ]);
    expect(withFact(hidden, 'where', true, undefined, order)).toEqual({});

    const more = withFact({}, 'description', true, sober, order);
    expect(more.items?.list.at(-1)).toEqual({ id: 'description', enabled: true, emoji: '' });
    expect(withFact(more, 'description', false, sober, order)).toEqual({});
  });

  it('keep the order, the names and the free texts the BDE wrote', () => {
    const own: TemplateContent = {
      items: {
        order: 'custom',
        list: [
          { id: 'where', enabled: true, label: 'Où ?' },
          { id: 'when', enabled: true },
          { id: 'text:abc123', enabled: true, text: 'Venez !' },
        ],
      },
    };
    const next = withFact(own, 'where', false, undefined, order);
    expect(next.items?.order).toBe('custom');
    expect(next.items?.list[0]).toEqual({ id: 'where', enabled: false, label: 'Où ?' });
    expect(next.items?.list[2]!.id).toBe('text:abc123');
    // what was given is not changed
    expect(own.items!.list[0]!.enabled).toBe(true);
    const named: TemplateContent = {
      items: {
        order: 'native',
        list: [
          ...order.map((id) => ({ id, enabled: true })),
          { id: 'summary', enabled: true, label: 'X' },
        ],
      },
    };
    expect(withFact(named, 'summary', false, undefined, order).items).toBeDefined();
  });
});

describe('whom a message mentions', () => {
  it('is what the style says, and the author of a proposal for an announcement', () => {
    expect(inheritedAbove('eventReminder', 'discord', {}, { above: '{@assignees}' }, false)).toBe(
      '{@assignees}',
    );
    expect(inheritedAbove('eventReminder', 'discord', {}, undefined, false)).toBe('');
    expect(inheritedAbove('eventConfirmed', 'slack', {}, undefined, false)).toBe('{@author}');
    expect(inheritedAbove('eventConfirmed', 'slack', {}, undefined, true)).toBe('');
    expect(inheritedAbove('eventConfirmed', 'slack', { mention: true }, undefined, true)).toBe(
      '{@author}',
    );
    expect(inheritedAbove('eventConfirmed', 'slack', { mention: false }, undefined, false)).toBe(
      '',
    );
    expect(inheritedAbove('eventConfirmed', 'email', { mention: true }, undefined, false)).toBe('');
  });

  it('can be nobody, which is stored, and what it inherits, which is not', () => {
    const same = { alone: '{@assignees}', written: '{@assignees}' };
    expect(withAbove({}, '', same)).toEqual({ above: '' });
    expect(withAbove({ above: '', title: 'A' }, '{@assignees}', same)).toEqual({ title: 'A' });
    // the announcement tells the author only while the BDE wrote nothing: once it did, the mention has to be written down
    const author = { alone: '{@author}', written: '' };
    expect(withAbove({}, '', author)).toEqual({ above: '' });
    expect(withAbove({ above: '' }, '{@author}', author)).toEqual({});
    expect(withAbove({ title: 'A' }, '{@author}', author)).toEqual({
      title: 'A',
      above: '{@author}',
    });
    expect(withAbove({ title: 'A' }, '', author)).toEqual({ title: 'A', above: '' });
  });

  it('is written down when the first change of an announcement would stop telling the author', () => {
    const shown = { shown: '{@author}', afterSaving: '' };
    expect(sealed('eventConfirmed', { title: 'A' }, shown)).toEqual({
      title: 'A',
      above: '{@author}',
    });
    expect(sealed('eventConfirmed', { above: '' }, shown)).toEqual({ above: '' });
    expect(
      sealed('eventConfirmed', { title: 'A' }, { shown: '{@author}', afterSaving: '{@author}' }),
    ).toEqual({ title: 'A' });
  });

  it('is said once each', () => {
    expect(mentionedKinds('{@role:bureau} {@here} {@here} salut')).toEqual(['bureau', 'here']);
  });
});
