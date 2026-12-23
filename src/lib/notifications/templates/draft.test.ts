import { describe, expect, it } from 'vitest';
import { buttonShown, isBlank, tidy, withButton } from './draft';
import { commonDefaults, type ChannelDefaults } from './defaults-shape';
import type { TemplateContent } from './types';

const DISCORD: ChannelDefaults = {
  eyebrow: 'New event confirmed',
  title: '{title}',
  emoji: '🎉',
  footer: 'BDE_Network',
  button: { label: 'View the event', native: false },
  items: {
    when: { label: 'When', emoji: '📅' },
    where: { label: 'Where', emoji: '📍' },
    description: {},
    category: { label: 'Category', emoji: '🏷️' },
    assignees: { label: 'Members in charge', emoji: '👥' },
    repeats: { label: 'Repeats', emoji: '🔁' },
  },
};
const EMAIL: ChannelDefaults = {
  ...DISCORD,
  emoji: '',
  footer: 'You receive this because you are a member of {bde}.',
  button: { label: 'View the event', native: true },
  subject: 'New event confirmed: {title}',
  note: 'The attached file adds the event to your calendar.',
  items: {
    when: { label: 'When' },
    where: { label: 'Where' },
    description: {},
    category: { label: 'Category' },
    assignees: { label: 'Members in charge' },
    repeats: { label: 'Repeats' },
  },
};
describe('the button', () => {
  it('is shown the way the channel does it, or as the BDE chose', () => {
    expect(buttonShown(null, DISCORD)).toBe(false);
    expect(buttonShown({}, EMAIL)).toBe(true);
    expect(buttonShown({ button: { enabled: true } }, DISCORD)).toBe(true);
    expect(buttonShown({ button: { enabled: false } }, EMAIL)).toBe(false);
  });

  it('stores a choice only when it differs from the channel’s way', () => {
    expect(withButton({}, { enabled: true }, DISCORD)).toEqual({ button: { enabled: true } });
    expect(withButton({ button: { enabled: true } }, { enabled: false }, DISCORD)).toEqual({});
    expect(withButton({}, { enabled: false }, EMAIL)).toEqual({ button: { enabled: false } });
    expect(withButton({ button: { enabled: false } }, { enabled: true }, EMAIL)).toEqual({});
  });

  it('stores a label only when it is not the platform’s, and an address only when there is one', () => {
    expect(withButton({}, { label: 'Open' }, EMAIL)).toEqual({ button: { label: 'Open' } });
    expect(withButton({ button: { label: 'Open' } }, { label: 'View the event' }, EMAIL)).toEqual(
      {},
    );
    expect(withButton({ button: { label: 'Open' } }, { label: '  ' }, EMAIL)).toEqual({});
    expect(withButton({}, { url: 'https://forms.example.fr/x' }, EMAIL)).toEqual({
      button: { url: 'https://forms.example.fr/x' },
    });
    expect(withButton({ button: { url: 'https://x.fr' } }, { url: null }, EMAIL)).toEqual({});
    expect(withButton({ button: { url: 'https://x.fr' } }, { url: ' ' }, EMAIL)).toEqual({});
  });

  it('turns the button on when an address is given for a channel that has none by itself', () => {
    expect(withButton({}, { url: 'https://forms.example.fr/x' }, DISCORD)).toEqual({
      button: { url: 'https://forms.example.fr/x', enabled: true },
    });
  });
});

describe('what a template says', () => {
  it('is blank when it says nothing, however many empty objects it holds', () => {
    expect(isBlank(null)).toBe(true);
    expect(isBlank({})).toBe(true);
    expect(isBlank({ button: {} })).toBe(true);
    expect(isBlank({ title: 'x' })).toBe(false);
    expect(isBlank({ emoji: '' })).toBe(false);
  });

  it('tidies away empty objects and undefined fields', () => {
    expect(tidy({ title: undefined, button: { label: undefined } } as TemplateContent)).toEqual({});
    expect(tidy({ button: { enabled: false, url: undefined } } as TemplateContent)).toEqual({
      button: { enabled: false },
    });
  });
});

describe('what the platform says for all channels', () => {
  it('keeps what they have in common and nothing where they differ', () => {
    const common = commonDefaults({ discord: DISCORD, email: EMAIL });
    expect(common.eyebrow).toBe('New event confirmed');
    expect(common.title).toBe('{title}');
    expect(common.emoji).toBe('');
    expect(common.footer).toBe('');
    expect(common.button.native).toBe(true);
    expect(common.items.when).toEqual({ label: 'When' });
    expect(common.subject).toBeUndefined();
  });

  it('works from whichever channels there are', () => {
    expect(commonDefaults({ email: EMAIL }).items.where).toEqual({ label: 'Where' });
    expect(commonDefaults({ slack: EMAIL }).button.label).toBe('View the event');
  });
});
