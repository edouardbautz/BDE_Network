import { describe, expect, it } from 'vitest';
import { isMentioned, withMention } from './mention-choice';

const here = { kind: 'here' } as const;
const assignees = { kind: 'assignees' } as const;
const bureau = { kind: 'role', key: 'bureau' } as const;

describe('a box is a mention of the text', () => {
  it('puts the mention after the ones the message starts with, before its words', () => {
    expect(withMention('', here, true)).toBe('{@here}');
    expect(withMention('Hello', here, true)).toBe('{@here} Hello');
    expect(withMention('{@here} Hello', bureau, true)).toBe('{@here} {@role:bureau} Hello');
    expect(withMention('{@here}\nHello', assignees, true)).toBe('{@here} {@assignees}\nHello');
    expect(withMention('Hello {@here}', assignees, true)).toBe('{@assignees} Hello {@here}');
  });

  it('does not write twice what is already there', () => {
    expect(withMention('Hello {@here}', here, true)).toBe('Hello {@here}');
  });

  it('clears every place that spells it, and nothing else', () => {
    expect(withMention('{@here} Hello {@here} {@role:bureau}', here, false)).toBe(
      'Hello {@role:bureau}',
    );
    expect(withMention('{@role:other} x', bureau, false)).toBe('{@role:other} x');
    expect(withMention('{@here}', here, false)).toBe('');
  });

  it('never takes an escaped brace or a plain word for a mention', () => {
    expect(isMentioned('{{@here}} @here', here)).toBe(false);
    expect(withMention('{{@here}} @here', here, false)).toBe('{{@here}} @here');
  });

  it('gives the text back when a box is ticked then cleared', () => {
    for (const text of ['', 'Hello', '{@here} Hello', '{@here}\nHello'])
      expect(withMention(withMention(text, assignees, true), assignees, false)).toBe(text);
  });
});
