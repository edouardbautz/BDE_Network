import { describe, expect, it } from 'vitest';
import { ITEMS } from './catalog';
import { EXAMPLE_PEOPLE, GROUPS_OF, MENTION_GROUPS } from './mention-groups';
import { renderAbove } from './mentions';
import { validateTemplate } from './schema';
import type { TemplateType } from './types';
import en from '../../../../messages/en.json';
import fr from '../../../../messages/fr.json';

const TYPES = Object.keys(ITEMS) as TemplateType[];

describe('the groups a notification can mention', () => {
  it('are accepted where they are offered, for all channels and each chat, and refused everywhere else', () => {
    for (const type of TYPES) {
      for (const group of MENTION_GROUPS) {
        for (const scope of ['all', 'discord', 'slack'] as const) {
          const checked = validateTemplate(type, scope, { above: `{@${group}}` });
          expect(checked.ok, `${type} ${scope} ${group}`).toBe(GROUPS_OF[type].includes(group));
          if (!checked.ok) expect(checked.issues[0]?.code).toBe('mentionNotForType');
        }
      }
    }
  });

  it('what was decided: who a reminder, a proposal, a request and a failed backup can call', () => {
    expect(GROUPS_OF.eventReminder).toContain('assignees');
    expect(GROUPS_OF.eventProposed).toContain('validators');
    expect(GROUPS_OF.memberPending).toEqual(['managers', 'owners']);
    expect(GROUPS_OF.backupFailed).toEqual(['owners']);
    expect(GROUPS_OF.eventApproved).toEqual([]);
  });

  it('have a name and a hint in both languages, and an example of their own', () => {
    for (const messages of [fr, en]) {
      for (const group of MENTION_GROUPS) {
        expect(messages.templates.mentions.groups[group]).toBeTruthy();
        expect(messages.templates.mentions.groupHints[group]).toBeTruthy();
      }
    }
    const ids = Object.values(EXAMPLE_PEOPLE).flatMap((person) => [person.discord, person.slack]);
    expect(new Set(ids).size).toBe(ids.length);
  });
});

describe('writing several groups in one message', () => {
  const PAULA = '111111111111111111';
  const SAM = '222222222222222222';

  it('writes somebody who is in two of them once', () => {
    const above = renderAbove(
      '{@assignees} {@author} hello',
      {},
      'discord',
      {},
      {
        assignees: { discord: [PAULA, SAM], slack: [] },
        author: { discord: [PAULA], slack: [] },
      },
    )!;
    expect(above.text.match(new RegExp(PAULA, 'g'))).toHaveLength(1);
    expect(above.mentions.users).toEqual([PAULA, SAM]);
  });

  it('cuts a very long group between two people: those written are pinged, the others are not', () => {
    const many = Array.from({ length: 150 }, (_, i) => `300000000000000${100 + i}`);
    const above = renderAbove(
      '{@validators}',
      {},
      'discord',
      {},
      {
        validators: { discord: many, slack: [] },
      },
    )!;
    expect(above.text.length).toBeLessThanOrEqual(2000);
    expect(above.text.endsWith('>')).toBe(true);
    // Discord refuses a message that names more than 100 people
    expect(above.mentions.users.length).toBeGreaterThan(80);
    expect(above.mentions.users.length).toBeLessThanOrEqual(100);
    expect(above.text.match(/<@/g)).toHaveLength(above.mentions.users.length);
  });
});
