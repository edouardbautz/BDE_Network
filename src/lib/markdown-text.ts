import { safeHref, type Block, type Inline, type ListBlock } from '@/lib/markdown';
import { truncate } from '@/lib/notifications/text';

/**
 * The Markdown of a description (see `lib/markdown.ts`) written for what is not a page: plain text, a Discord card, a Slack
 * message. It is always written from the tree, never from what was typed: a mark is either turned into the one the channel draws or left
 * out, and a cut never leaves half of a pair behind.
 *
 * A link is written "words (address)" everywhere: a chat that hid the address behind the words would let a member send people anywhere
 * from a card that carries the BDE's name.
 */

interface Dialect {
  strong: (text: string, next: string | undefined, previous: string | undefined) => string;
  em: Dialect['strong'];
  strike: Dialect['strong'];
  code: (text: string) => string;
  /** What was typed as words, so that the channel does not read a mark in it. */
  words: (text: string) => string;
  /** The first words of a line, which could open a heading or a quote. */
  lineStart: (text: string) => string;
  bullet: string;
  quote: string;
  fence: string;
}

const same = (text: string) => text;
const ZERO_WIDTH_SPACE = String.fromCharCode(0x200b);
const isWord = (char: string | undefined) => char !== undefined && /[\p{L}\p{N}_*~]/u.test(char);

const PLAIN: Dialect = {
  strong: same,
  em: same,
  strike: same,
  code: same,
  words: same,
  lineStart: same,
  bullet: '•',
  quote: '    ',
  fence: '',
};

const DISCORD: Dialect = {
  strong: (text) => `**${text}**`,
  // `_` closes nothing in the middle of a word; `*` does, but is mixed up with the marks of a bold text inside it.
  em: (text, next) => (isWord(next) ? `*${text}*` : `_${text}_`),
  strike: (text) => `~~${text}~~`,
  code: (text) => (text.includes('`') ? `\`\` ${text} \`\`` : `\`${text}\``),
  words: (text) => text.replace(/[\\*_`]|~~|\|\|/g, (mark) => mark.replace(/./g, '\\$&')),
  lineStart: (text) => text.replace(/^(#{1,3} |-# |>)/, '\\$1'),
  bullet: '-',
  quote: '│ ', // a Discord quote holds no other quote, and the description already is one
  fence: '```',
};

/** Slack reads its marks at the edge of a word only: a zero-width space makes one. */
const slackMark =
  (mark: string): Dialect['strong'] =>
  (text, next, previous) =>
    `${isWord(previous) ? ZERO_WIDTH_SPACE : ''}${mark}${text}${mark}${isWord(next) ? ZERO_WIDTH_SPACE : ''}`;

const SLACK: Dialect = {
  strong: slackMark('*'),
  em: slackMark('_'),
  strike: slackMark('~'),
  code: (text) => (text.includes('`') ? text : `\`${text}\``),
  words: same, // Slack has no way to escape a mark
  lineStart: same,
  bullet: '•',
  quote: '> ',
  fence: '```',
};

const inlineText = (nodes: readonly Inline[]): string =>
  nodes.map((node) => ('text' in node ? node.text : inlineText(node.children))).join('');

/** The address as a person reads it: a mail address without `mailto:`. */
const readable = (href: string) => href.replace(/^mailto:/i, '');

/** The address of a link when its words do not already say it, or null. */
function addressBeside(node: Extract<Inline, { type: 'link' }>): string | null {
  const said = inlineText(node.children).trim();
  return safeHref(said) === node.href || said === readable(node.href) ? null : readable(node.href);
}

const addresses = (nodes: readonly Inline[]): string =>
  nodes
    .map((node) =>
      node.type === 'link' ? node.href : 'children' in node ? addresses(node.children) : '',
    )
    .join('');

function writeInline(nodes: readonly Inline[], dialect: Dialect, inside: readonly string[] = []) {
  let out = '';
  nodes.forEach((node, index) => {
    switch (node.type) {
      case 'text':
        out += dialect.words(node.text);
        break;
      case 'code':
        out += dialect.code(node.text);
        break;
      case 'link': {
        const address = addressBeside(node);
        // The address typed as it is stays whole: an escaped `_` would break it.
        out +=
          address === null
            ? inlineText(node.children)
            : `${writeInline(node.children, dialect, inside)} (${address})`;
        break;
      }
      default: {
        const text = writeInline(node.children, dialect, [...inside, node.type]);
        // The same mark twice would close the first one; one inside an address would close it too.
        const clashes = inside.includes(node.type) || /[*_~]/.test(addresses(node.children));
        const next = nodes[index + 1];
        const previous = nodes[index - 1];
        out += clashes
          ? text
          : dialect[node.type](
              text,
              next && inlineText([next])[0],
              previous && inlineText([previous]).slice(-1),
            );
      }
    }
  });
  return out;
}

function writeList(list: ListBlock, dialect: Dialect, indent = ''): string[] {
  return list.items.flatMap((item, index) => {
    const mark = list.ordered ? `${list.start + index}.` : dialect.bullet;
    const under = indent + ' '.repeat(mark.length + 1);
    return [
      ...item.lines.map(
        (line, i) => `${i === 0 ? `${indent}${mark} ` : under}${writeInline(line, dialect)}`,
      ),
      ...item.lists.flatMap((inner) => writeList(inner, dialect, under)),
    ];
  });
}

function writeBlock(block: Block, dialect: Dialect): string[] {
  switch (block.type) {
    case 'heading':
      return [writeInline([{ type: 'strong', children: block.children }], dialect)];
    case 'paragraph':
      return block.lines.map((line) => dialect.lineStart(writeInline(line, dialect)));
    case 'list':
      return writeList(block, dialect);
    case 'quote':
      return writeBlocks(block.blocks, dialect).map((line) => `${dialect.quote}${line}`.trimEnd());
    case 'code': {
      if (!dialect.fence) return block.text.split('\n');
      const text = block.text.replace(/`(?=``)/g, `\`${ZERO_WIDTH_SPACE}`);
      return [dialect.fence, ...text.split('\n'), dialect.fence];
    }
    case 'rule':
      return ['———'];
  }
}

/** The blocks with an empty line between them, but under a heading. */
function writeBlocks(blocks: readonly Block[], dialect: Dialect): string[] {
  return blocks.flatMap((block, index) => [
    ...(index > 0 && blocks[index - 1]!.type !== 'heading' ? [''] : []),
    ...writeBlock(block, dialect),
  ]);
}

const write = (dialect: Dialect) => (blocks: readonly Block[]) =>
  writeBlocks(blocks, dialect).join('\n');

/** The text with no mark at all. */
export const markdownToText = write(PLAIN);
/** For a Discord card. What a member typed must still go through `defuseDiscordLinks` and the adapter. */
export const markdownToDiscord = write(DISCORD);
/** For a `mrkdwn` field. What a member typed must still go through `neutralizeForSlack`. */
export const markdownToSlack = write(SLACK);

/** How many characters are left, and whether the text was cut. */
interface Room {
  left: number;
  cut: boolean;
}

const size = (text: string) => Array.from(text).length;

function clipText(text: string, room: Room): string {
  const length = size(text);
  if (length <= room.left) {
    room.left -= length;
    return text;
  }
  // One more character, so that a text one too long is cut like the others.
  const kept = truncate(`${text}.`, room.left + 1);
  room.left = 0;
  room.cut = true;
  return kept;
}

function clipInline(nodes: readonly Inline[], room: Room): Inline[] {
  const out: Inline[] = [];
  for (const node of nodes) {
    if (room.cut) break;
    if ('text' in node) {
      out.push({ ...node, text: clipText(node.text, room) });
    } else if (node.type === 'link') {
      const address = addressBeside(node);
      const needed = size(inlineText(node.children)) + (address ? size(address) + 3 : 0);
      if (needed <= room.left) {
        room.left -= needed;
        out.push(node);
      } else {
        // Half an address leads somewhere else: the words are kept, as far as they go, and the link is not.
        const words = address ? clipInline(node.children, room) : [];
        out.push(...words);
        if (!room.cut) out.push({ type: 'text', text: '…' });
        room.cut = true;
      }
    } else {
      out.push({ ...node, children: clipInline(node.children, room) });
    }
  }
  return out;
}

function clipLines(lines: readonly Inline[][], room: Room): Inline[][] {
  const out: Inline[][] = [];
  for (const line of lines) {
    if (room.cut) break;
    if (out.length > 0) room.left = Math.max(0, room.left - 1);
    out.push(clipInline(line, room));
  }
  return out;
}

function clipList(list: ListBlock, room: Room): ListBlock {
  const items: ListBlock['items'] = [];
  for (const item of list.items) {
    if (room.cut) break;
    if (items.length > 0) room.left = Math.max(0, room.left - 1);
    const lines = clipLines(item.lines, room);
    const lists: ListBlock[] = [];
    for (const inner of item.lists) {
      if (room.cut) break;
      lists.push(clipList(inner, room));
    }
    items.push({ lines, lists });
  }
  return { ...list, items };
}

function clipAll(blocks: readonly Block[], room: Room): Block[] {
  const out: Block[] = [];
  for (const block of blocks) {
    if (room.cut) break;
    if (out.length > 0) room.left = Math.max(0, room.left - 2);
    switch (block.type) {
      case 'heading':
        out.push({ ...block, children: clipInline(block.children, room) });
        break;
      case 'paragraph':
        out.push({ ...block, lines: clipLines(block.lines, room) });
        break;
      case 'list':
        out.push(clipList(block, room));
        break;
      case 'quote':
        out.push({ ...block, blocks: clipAll(block.blocks, room) });
        break;
      case 'code':
        out.push({ ...block, text: clipText(block.text, room) });
        break;
      case 'rule':
        out.push(block);
    }
  }
  return out;
}

/** The first `max` characters of a description, cut at a word with "…", every mark still closed. The address of a link counts. */
export function clipMarkdown(blocks: readonly Block[], max: number): Block[] {
  const room = { left: max, cut: false };
  const whole = clipAll(blocks, room);
  return room.cut ? clipAll(blocks, { left: max - 1, cut: false }) : whole;
}
