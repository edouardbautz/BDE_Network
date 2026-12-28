import { describe, expect, it } from 'vitest';
import { parseMarkdown } from './markdown';
import { clipMarkdown, markdownToDiscord, markdownToSlack, markdownToText } from './markdown-text';

const text = (source: string) => markdownToText(parseMarkdown(source));
const discord = (source: string) => markdownToDiscord(parseMarkdown(source));
const slack = (source: string) => markdownToSlack(parseMarkdown(source));

describe('a description as plain text', () => {
  it('has no mark left, whatever the block', () => {
    expect(
      text(
        '## Programme\nUn **DJ set**, un _buffet_ et ~~rien~~ `42`.\n\n- Boissons\n  - Jus\n- Snacks\n\n3. Trois\n4. Quatre\n\n> Venez\n\n---\n\n```\ncode  ici\n```',
      ),
    ).toBe(
      'Programme\nUn DJ set, un buffet et rien 42.\n\n• Boissons\n  • Jus\n• Snacks\n\n3. Trois\n4. Quatre\n\n    Venez\n\n———\n\ncode  ici',
    );
  });

  it('writes the address of a link after its words, once', () => {
    expect(text('[Billets](https://a.example/b)')).toBe('Billets (https://a.example/b)');
    expect(text('https://a.example <https://b.example/x>')).toBe(
      'https://a.example https://b.example/x',
    );
    expect(text('[bde@a.example](mailto:bde@a.example) [nous](mailto:bde@a.example)')).toBe(
      'bde@a.example nous (bde@a.example)',
    );
  });

  it('says where a link really goes when its words are another address', () => {
    expect(text('[https://bank.example](https://evil.example/)')).toBe(
      'https://bank.example (https://evil.example/)',
    );
  });

  it('leaves a text without Markdown as it was typed', () => {
    const plain = 'DJ set, photomaton.\nEntrée libre.\n\nÀ bientôt * !';
    expect(text(plain)).toBe(plain);
    expect(discord('DJ set.\n\nÀ bientôt !')).toBe('DJ set.\n\nÀ bientôt !');
    expect(slack(plain)).toBe(plain);
  });
});

describe('a description in a Discord card', () => {
  it('uses the marks Discord draws, and its headings are bold, not as large as those of the card', () => {
    expect(discord('## Un **titre**\n**a** _b_ ~~c~~ `d`\n- x\n  - y')).toBe(
      '**Un titre**\n**a** _b_ ~~c~~ `d`\n\n- x\n  - y',
    );
    expect(discord('__gras__ *a*b')).toBe('**gras** *a*b');
    expect(discord('#### Petit')).toBe('**Petit**');
  });

  it('keeps as text what was escaped, so that Discord reads no mark in it', () => {
    expect(discord('\\*pas gras\\* snake_case')).toBe('\\*pas gras\\* snake\\_case');
    expect(discord('a ||secret||')).toBe('a \\|\\|secret\\|\\|');
    expect(discord('-# petit')).toBe('\\-# petit');
    expect(discord('\\# titre')).toBe('\\# titre');
  });

  it('never breaks an address, and lets none close the mark around it', () => {
    expect(discord('https://a.example/x_y_z')).toBe('https://a.example/x_y_z');
    expect(discord('_voir https://a.example/x_y ici_')).toBe('voir https://a.example/x_y ici');
  });

  it('cannot be ended early by the marks of a block of code or of code in a line', () => {
    expect(discord('~~~\na ``` b\n~~~').match(/```/g)).toHaveLength(2);
    expect(discord('``a ` b``')).toBe('`` a ` b ``');
  });
});

describe('a description in a Slack message', () => {
  it('uses the marks of Slack, which are not those of Markdown', () => {
    expect(slack('# Titre\n**a** _b_ ~~c~~ `d`\n- x\n> y')).toBe(
      '*Titre*\n*a* _b_ ~c~ `d`\n\n• x\n\n> y',
    );
  });

  it('gives a mark inside a word the edge Slack needs', () => {
    expect(slack('in**cro**yable')).toBe('in\u200b*cro*\u200byable');
  });
});

describe('cutting a description', () => {
  const cut = (source: string, max: number) => clipMarkdown(parseMarkdown(source), max);

  it('leaves what fits alone, to the character', () => {
    expect(markdownToText(cut('y'.repeat(50), 50))).toBe('y'.repeat(50));
    expect(markdownToText(cut('y'.repeat(51), 50))).toBe(`${'y'.repeat(49)}…`);
  });

  it('never leaves a mark open', () => {
    expect(markdownToDiscord(cut(`**${'mot '.repeat(30)}fin**`, 20))).toBe('**mot mot mot mot…**');
    expect(markdownToSlack(cut(`~~${'mot '.repeat(30)}fin~~`, 20))).toBe('~mot mot mot mot…~');
  });

  it('never cuts an address: the words stay, the link goes', () => {
    const short = markdownToText(cut('Voir [les billets](https://a.example/tres/long) ici', 25));
    expect(short).toBe('Voir les billets…');
    expect(markdownToText(cut('Voir https://a.example/tres/long', 20))).toBe('Voir …');
  });

  it.each([
    'a\n\n- b\n- c\n  - d\n\n> e\n\n```\nf\ng\n```\n\n---\n\n## h\n[i](https://a.example) **j _k_**',
    '**a** '.repeat(40),
    '- a\n'.repeat(40),
    '> a\n>\n'.repeat(20),
  ])('keeps to the limit of visible characters and says it was cut', (source) => {
    const letters = (value: string) => value.replace(/[•\s\d.—]/g, '').length;
    for (let max = 1; max < 60; max += 1) {
      const out = markdownToText(cut(source, max));
      expect(letters(out)).toBeLessThanOrEqual(max);
      if (out !== markdownToText(parseMarkdown(source))) expect(out).toContain('…');
    }
  });
});
