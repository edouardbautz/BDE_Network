import { describe, expect, it } from 'vitest';
import { GROUPS_OF } from './mention-groups';
import { mentionsIn, renderAbove, type MentionIds } from './mentions';
import { validateTemplate, type TemplateScope } from './schema';
import { ITEMS } from './catalog';
import type { TemplateType } from './types';

const TEMPLATE_TYPES = Object.keys(ITEMS) as TemplateType[];

/**
 * `{@author}`: the mention of the author of an event, in the messages about the event that are not already for them. It stands for ONE person, by
 * the Discord or Slack id they gave on their profile: the template never types an id, nothing a member wrote can make one, and it is not the
 * staff's (`{@staff}` is another list).
 */

const AUTHOR: MentionIds = { discord: ['348291047563210241'], slack: ['U04ABCD1234'] };
const STAFF: MentionIds = { discord: ['348291047563210299'], slack: ['U04STAFF999'] };

describe('rendering {@author}', () => {
  it('pings the author by their id, and allows exactly that person to be pinged', () => {
    const above = renderAbove(
      'Bravo {@author} !',
      {},
      'discord',
      {},
      { staff: STAFF, author: AUTHOR },
    )!;
    expect(above.text).toBe('Bravo <@348291047563210241> !');
    expect(above.mentions).toEqual({ everyone: false, roles: [], users: ['348291047563210241'] });
    expect(renderAbove('{@author}', {}, 'slack', {}, { author: AUTHOR })!.text).toBe(
      '<@U04ABCD1234>',
    );
  });

  it('is not the staff: the two lists never mix', () => {
    const above = renderAbove(
      '{@staff} {@author}',
      {},
      'discord',
      {},
      { staff: STAFF, author: AUTHOR },
    )!;
    expect(above.mentions.users).toEqual(['348291047563210299', '348291047563210241']);
    expect(renderAbove('{@author}', {}, 'discord', {}, { staff: STAFF })).toBeUndefined();
  });

  it('mentions nobody when the author gave no id for the platform', () => {
    expect(
      renderAbove(
        '{@author}',
        {},
        'discord',
        {},
        { author: { discord: [], slack: ['U04ABCD1234'] } },
      ),
    ).toBeUndefined();
  });

  it('is only read where the template spells it: the same words in a variable are defused', () => {
    const above = renderAbove(
      '{title}',
      { title: '{@author} <@348291047563210241>' },
      'discord',
      {},
      { author: AUTHOR },
    )!;
    expect(above.mentions.users).toEqual([]);
    expect(above.text).not.toContain('<@348291047563210241>');
  });

  it('is read as a mention by the parser', () => {
    expect(mentionsIn('a {@author} b')).toEqual([{ kind: 'author' }]);
  });
});

describe('validating {@author}', () => {
  const issues = (type: TemplateType, scope: TemplateScope, above: string) => {
    const result = validateTemplate(type, scope, { above });
    return result.ok ? [] : result.issues.map((issue) => issue.code);
  };

  it('is accepted in the announcement of an event, for all the channels and for each chat', () => {
    for (const scope of ['all', 'discord', 'slack'] as const) {
      expect(issues('eventConfirmed', scope, 'Bravo {@author}')).toEqual([]);
    }
  });

  it('is refused everywhere else: it would ping a person for a message that is not about them', () => {
    for (const type of TEMPLATE_TYPES.filter((type) => !GROUPS_OF[type].includes('author'))) {
      expect(issues(type, 'discord', '{@author}')).toContain('mentionNotForType');
    }
  });

  it('is refused in an e-mail, which has no message above the card', () => {
    expect(issues('eventConfirmed', 'email', '{@author}').length).toBeGreaterThan(0);
  });
});
