import { describe, expect, it } from 'vitest';
import { renderAbove, type MentionPeople } from './mentions';

/**
 * The message above a card is the only text that can ping, and a BDE may put in it what members typed. Every text of this list is given to every
 * way of writing the message: nobody is mentioned but the people the template names, and no word leads to another site.
 */
const TYPED = [
  '@everyone',
  'everyone',
  'here',
  '@every',
  'one',
  '@EVERYONE',
  '<@123456789012345678>',
  '<@&123456789012345678>',
  '@123456789012345678>',
  '#123456789012345678>',
  '<!channel>',
  '!channel>',
  '{@everyone}',
  '{@owners}',
  '{@role:bureau}',
  '{title}',
  '[Tickets](https://evil.example)',
  '](https://evil.example)',
  '(https://evil.example)',
  'https://evil.example',
  '[Tickets]',
  '<https://evil.example|Tickets>',
];
const TEMPLATES = [
  '{title}',
  '@{title}',
  '{title}{place}',
  '@{title}{place}',
  '<{title}',
  '<@{title}>',
  '<!{title}>',
  '[Tickets]{title}',
  '{title}({place})',
  '{@assignees} {title} {place}',
  '{@here} @{title}{place}',
  '{{@{title}}}',
];
const PEOPLE: MentionPeople = {
  assignees: { discord: ['222222222222222222'], slack: ['UBBBBBBBB'] },
  owners: { discord: ['333333333333333333'], slack: ['UCCCCCCCC'] },
};

describe.each(TEMPLATES)('what a member typed, in the message "%s"', (template) => {
  const every = TYPED.flatMap((title) => TYPED.map((place) => ({ title, place })));
  const named = template.includes('{@assignees}');
  const here = template.includes('{@here}');

  it('mentions nobody else on Discord, and is not a link of its own', () => {
    for (const values of every) {
      const above = renderAbove(template, values, 'discord', {}, PEOPLE);
      if (!above) continue;
      const { text, mentions } = above;
      const at = JSON.stringify({ values, text });
      expect(mentions, at).toEqual({
        everyone: here,
        roles: [],
        users: named ? ['222222222222222222'] : [],
      });
      const written = text.match(/@(?:everyone|here)\b|<[@#!][^>]*>/gi) ?? [];
      expect(written, at).toEqual(here ? ['@here'] : named ? ['<@222222222222222222>'] : []);
      expect(text, at).not.toMatch(/\]\(/);
    }
  });

  it('mentions nobody else on Slack, and is not a link of its own', () => {
    for (const values of every) {
      const text = renderAbove(template, values, 'slack', {}, PEOPLE)?.text ?? '';
      const written = text.match(/<[^>]*>/g) ?? [];
      expect(written, JSON.stringify({ values, text })).toEqual(
        here ? ['<!here>'] : named ? ['<@UBBBBBBBB>'] : [],
      );
    }
  });
});

it('leaves an ordinary text as it was typed, and a link the BDE wrote itself', () => {
  const said = (template: string, title: string) =>
    renderAbove(template, { title }, 'discord')?.text;
  expect(said('New: {title}!', 'Movie night [free] (bring a friend) @ the lounge')).toBe(
    'New: Movie night [free] (bring a friend) @ the lounge!',
  );
  expect(said('[Tickets](https://bde.example.fr) {title}', 'Gala')).toBe(
    '[Tickets](https://bde.example.fr) Gala',
  );
});
