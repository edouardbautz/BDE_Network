import { describe, expect, it } from 'vitest';
import { parseInline, parseMarkdown, safeHref, type ListBlock } from './markdown';

describe('safeHref', () => {
  it.each([
    ['https://profile.intra.42.fr/events/1', 'https://profile.intra.42.fr/events/1'],
    ['http://example.org', 'http://example.org/'],
    ['mailto:bde@example.org', 'mailto:bde@example.org'],
  ])('keeps %s', (input, href) => expect(safeHref(input)).toBe(href));

  it.each([
    'javascript:alert(1)',
    ' JavaScript:alert(1)',
    'java\tscript:alert(1)',
    'data:text/html;base64,PHNjcmlwdD4=',
    'vbscript:x',
    '//evil.example',
    '/relative',
    'file:///etc/passwd',
    '',
  ])('refuses %j', (input) => expect(safeHref(input)).toBeNull());
});

describe('parseInline', () => {
  it('reads bold, italic, code and links', () => {
    expect(parseInline('a **b** _c_ `d` [e](https://x.org)')).toEqual([
      { type: 'text', text: 'a ' },
      { type: 'strong', children: [{ type: 'text', text: 'b' }] },
      { type: 'text', text: ' ' },
      { type: 'em', children: [{ type: 'text', text: 'c' }] },
      { type: 'text', text: ' ' },
      { type: 'code', text: 'd' },
      { type: 'text', text: ' ' },
      { type: 'link', href: 'https://x.org/', children: [{ type: 'text', text: 'e' }] },
    ]);
  });

  it('leaves an emphasis that never closes as typed, and a snake_case word alone', () => {
    expect(parseInline('**oups')).toEqual([{ type: 'text', text: '**oups' }]);
    expect(parseInline('un_mot_en_snake_case')).toEqual([
      { type: 'text', text: 'un_mot_en_snake_case' },
    ]);
    expect(parseInline('2 * 3 * 4')).toEqual([{ type: 'text', text: '2 * 3 * 4' }]);
  });

  it('shows an image as its description and never as a picture', () => {
    expect(parseInline('![logo](https://evil.example/x.png)')).toEqual([
      { type: 'text', text: 'logo' },
    ]);
  });

  it('keeps a link with an address that runs as text', () => {
    expect(parseInline('[clic](javascript:alert(1))')).toEqual([
      { type: 'text', text: '[clic](javascript:alert(1))' },
    ]);
  });

  it('reads bold and italic together, one inside the other', () => {
    const text = (value: string) => ({ type: 'text', text: value });
    const both = [{ type: 'strong', children: [{ type: 'em', children: [text('x')] }] }];
    expect(parseInline('***x***')).toEqual(both);
    expect(parseInline('*a **b** c*')).toEqual([
      { type: 'em', children: [text('a '), { type: 'strong', children: [text('b')] }, text(' c')] },
    ]);
    expect(parseInline('**a *b***')).toEqual([
      { type: 'strong', children: [text('a '), { type: 'em', children: [text('b')] }] },
    ]);
  });

  it('reads struck text, and leaves a tilde alone', () => {
    expect(parseInline('~~annulé~~')).toEqual([
      { type: 'strike', children: [{ type: 'text', text: 'annulé' }] },
    ]);
    for (const typed of ['~30 personnes~', '~~ non ~~', '~~jamais fermé', '~~~~']) {
      expect(parseInline(typed)).toEqual([{ type: 'text', text: typed }]);
    }
    expect(parseInline('\\~~non~~')[0]).toEqual({ type: 'text', text: '~~non~~' });
  });

  it('reads two underscores as standard Markdown does: bold, there is no underlining', () => {
    expect(parseInline('__x__')).toEqual([
      { type: 'strong', children: [{ type: 'text', text: 'x' }] },
    ]);
    expect(parseInline('<u>x</u>')).toEqual([{ type: 'text', text: '<u>x</u>' }]);
  });

  it('reads code that holds a mark, and formats nothing inside code', () => {
    expect(parseInline('``a ` b``')).toEqual([{ type: 'code', text: 'a ` b' }]);
    expect(parseInline('`**a**`')).toEqual([{ type: 'code', text: '**a**' }]);
    expect(parseInline('``a`')).toEqual([{ type: 'text', text: '``a`' }]);
  });

  it.each([
    ['voir https://x.org.', 'https://x.org', 'https://x.org/'],
    ['(https://x.org/a)', 'https://x.org/a', 'https://x.org/a'],
    ['https://x.org/N_(ville), ici', 'https://x.org/N_(ville)', 'https://x.org/N_(ville)'],
    ['<https://x.org/a>', 'https://x.org/a', 'https://x.org/a'],
    ['<mailto:a@x.org>', 'mailto:a@x.org', 'mailto:a@x.org'],
  ])('makes a link of an address typed as it is: %s', (typed, shown, href) => {
    expect(parseInline(typed)).toContainEqual({
      type: 'link',
      href,
      children: [{ type: 'text', text: shown }],
    });
  });

  it.each([
    '<javascript:alert(1)>',
    'javascript:alert(1)',
    'data:text/html,x',
    'xhttps://a.org',
    '<iframe src="https://a.org">',
    'a=https://a.org',
    '<b>',
    'https://',
  ])('makes no link of %s', (typed) =>
    expect(parseInline(typed)).toEqual([{ type: 'text', text: typed }]),
  );

  it('keeps the brackets of an address, and never puts a link inside a link', () => {
    expect(parseInline('[Nice](https://x.org/N_(ville)) !')).toEqual([
      { type: 'link', href: 'https://x.org/N_(ville)', children: [{ type: 'text', text: 'Nice' }] },
      { type: 'text', text: ' !' },
    ]);
    expect(parseInline('[https://a.org](https://b.org)')).toEqual([
      { type: 'link', href: 'https://b.org/', children: [{ type: 'text', text: 'https://a.org' }] },
    ]);
  });

  it('honours an escape', () => {
    expect(parseInline('\\*pas gras\\*')).toEqual([{ type: 'text', text: '*pas gras*' }]);
  });

  it('keeps a tag as the text it is', () => {
    expect(parseInline('<img src=x onerror=alert(1)>')).toEqual([
      { type: 'text', text: '<img src=x onerror=alert(1)>' },
    ]);
  });

  it('stops nesting at a depth, whatever it is given', () => {
    expect(() => parseInline('**__'.repeat(3000) + '*_x')).not.toThrow();
  });
});

describe('parseMarkdown', () => {
  it('reads the blocks of a description', () => {
    const blocks = parseMarkdown(
      '## Titre\n\nUne ligne\nune autre\n\n- a\n- b\n\n1. un\n2. deux\n\n> cité\n\n---\n\n```\ncode **brut**\n```',
    );
    expect(blocks.map((b) => b.type)).toEqual([
      'heading',
      'paragraph',
      'list',
      'list',
      'quote',
      'rule',
      'code',
    ]);
    expect(blocks[1]).toMatchObject({ lines: [expect.any(Array), expect.any(Array)] });
    expect(blocks[3]).toMatchObject({ ordered: true });
    expect(blocks[6]).toEqual({ type: 'code', text: 'code **brut**' });
  });

  /** A list written the way a person reads it: `a(b c) d`. */
  const outline = (list: ListBlock): string =>
    (list.ordered ? `${list.start}:` : '') +
    list.items
      .map(
        (item) =>
          item.lines
            .map((line) => line.map((part) => (part.type === 'text' ? part.text : '?')).join(''))
            .join('/') + item.lists.map((inner) => `(${outline(inner)})`).join(''),
      )
      .join(' ');

  it.each([
    ['- a\n  - b\n    - c\n- d', 'a(b(c)) d'],
    ['1. a\n   - b\n   - c\n2. d', '1:a(b c) d'],
    ['- a\n  1. b\n  2. c', 'a(1:b c)'],
    ['- a\n  - b\n  1. c', 'a(b)(1:c)'],
    // a number is three columns wide: two are not enough to be inside it (the rule of Markdown, so the preview does not promise more)
    ['1. a\n  2. b', '1:a b'],
    ['3. a\n4. b', '3:a b'],
    ['- a\n\n- b', 'a b'],
    ['- a\n  suite\n- b', 'a/suite b'],
    ['- a\n  - b\n  suite', 'a(b/suite)'],
    ['- a\n\t- b', 'a(b)'],
    [
      '- a\n    - b\n        - c\n            - d\n                - e\n                    - f',
      'a(b(c(d e f)))',
    ],
  ])('reads lists inside lists: %j', (source, expected) => {
    const blocks = parseMarkdown(source);
    expect(blocks).toHaveLength(1);
    expect(outline(blocks[0] as ListBlock)).toBe(expected);
  });

  it('ends a list where another kind, a heading or a text begins', () => {
    const types = (source: string) => parseMarkdown(source).map((block) => block.type);
    expect(types('- a\n1. b')).toEqual(['list', 'list']);
    expect(types('- a\n## b')).toEqual(['list', 'heading']);
    expect(types('- a\nb')).toEqual(['list', 'paragraph']);
    expect(types('- a\n\nb')).toEqual(['list', 'paragraph']);
    expect(types('- a\n- - -\n- b')).toEqual(['list', 'rule', 'list']);
  });

  it('closes a block of code with the marks that opened it, and reads ```code``` on one line as code', () => {
    expect(parseMarkdown('```js\n- a\n  b\n```')).toEqual([{ type: 'code', text: '- a\n  b' }]);
    expect(parseMarkdown('~~~\n```\n~~~')).toEqual([{ type: 'code', text: '```' }]);
    expect(parseMarkdown('```x```\nsuite')).toMatchObject([{ type: 'paragraph' }]);
  });

  it('stays quick on what is written to slow it down', () => {
    const start = Date.now();
    for (const piece of ['*a ', '**a ', '~~a ', '*_~~[', '[a](', '<a ', 'http://', '- ']) {
      parseMarkdown(piece.repeat(5000 / piece.length));
    }
    parseMarkdown(Array.from({ length: 95 }, (_, n) => `${' '.repeat(n)}- a`).join('\n'));
    parseMarkdown(`https://a${'.'.repeat(4900)}`);
    expect(Date.now() - start).toBeLessThan(2000);
  });

  it.each([
    ['a heading and spaces', '# a', ' ', 'x'],
    ['a heading and marks', '# a', ' #', 'x'],
    ['a rule and spaces', '---', ' ', 'x'],
    ['an item and spaces', '- a', ' ', 'x'],
    ['a quote and spaces', '> # a', ' ', 'x'],
    ['a fence and spaces', '```', ' ', '`'],
    ['empty lines in a list', '- a', '\n', '- b'],
  ])('is not held up by a long line: %s', (_name, before, run, after) => {
    const start = performance.now();
    parseMarkdown(before + run.repeat(4900 / run.length) + after);
    expect(performance.now() - start).toBeLessThan(500);
  });

  it('reads a heading as it always did, whatever closes it', () => {
    const before = /^(#{1,6})\s+(.*?)\s*#*\s*$/;
    const marks = ['#', ' ', 'a', '\u00a0', '# ', ' #'];
    let seed = 7;
    const next = (max: number) => (seed = (seed * 48271) % 2147483647) % max;
    for (let round = 0; round < 3000; round += 1) {
      const line = `#${Array.from({ length: next(9) }, () => marks[next(marks.length)]).join('')}`;
      const expected = before.exec(line);
      const [block] = parseMarkdown(line);
      if (!expected) expect(block?.type, JSON.stringify(line)).not.toBe('heading');
      else {
        const text = expected[2]!;
        expect(block, JSON.stringify(line)).toEqual({
          type: 'heading',
          level: expected[1]!.length,
          children: text === '' ? [] : [{ type: 'text', text }],
        });
      }
    }
  });

  it('keeps the line breaks of a paragraph (what the description always showed)', () => {
    const [paragraph] = parseMarkdown('un\ndeux\ntrois');
    expect(paragraph).toMatchObject({ type: 'paragraph' });
    expect((paragraph as { lines: unknown[] }).lines).toHaveLength(3);
  });

  it('reads a closed heading and a text with nothing in it', () => {
    expect(parseMarkdown('# Titre #')).toEqual([
      { type: 'heading', level: 1, children: [{ type: 'text', text: 'Titre' }] },
    ]);
    expect(parseMarkdown('   ')).toEqual([]);
  });

  it('survives a hostile text: nothing becomes HTML, nothing runs away', () => {
    const hostile = [
      '<script>alert(1)</script>',
      '[x](javascript:alert(1))',
      '![x](https://evil.example/p.png)',
      '> '.repeat(500),
      '- '.repeat(5000),
      '`'.repeat(9999),
      '[a](' + '('.repeat(5000),
    ].join('\n');
    const start = Date.now();
    const blocks = parseMarkdown(hostile);
    expect(Date.now() - start).toBeLessThan(2000);
    expect(JSON.stringify(blocks)).not.toMatch(/"href":"javascript/i);
  });
});
