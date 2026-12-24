// A small Markdown reader for the description of an event: the part of Markdown that formatting a description needs, turned into a
// tree that a component draws as elements. It never produces HTML: what a member typed (a tag, a script, an address that
// is not http, https or mailto) stays text or is dropped, whatever it contains. That is why it is not a library: the
// platform needs a preview that cannot be turned against it, and a few kilobytes less to send to the browser.
//
// Supported: headings (# to ######), paragraphs, bold (** or __), italic (* or _), strikethrough (~~), code (`), links
// ([text](address), <address>, and an address typed as it is), bulleted and numbered lists, one inside the other, quotes (>), blocks of
// code (``` or ~~~) and a rule (---). A line break inside a paragraph is kept (what the description has always shown). Anything else is
// shown as typed. **Standard Markdown only** (CommonMark, and the strikethrough and bare addresses of GitHub's): the text is copied to
// other platforms, so the reader never gives a mark a meaning of its own. Underlining has no mark in Markdown (`__` is bold there, Discord
// alone reads it otherwise): there is none.

export type Inline =
  | { type: 'text'; text: string }
  | { type: 'strong'; children: Inline[] }
  | { type: 'em'; children: Inline[] }
  | { type: 'strike'; children: Inline[] }
  | { type: 'code'; text: string }
  | { type: 'link'; href: string; children: Inline[] };

/** One line of a list: its text (with the line breaks typed in it) and the lists it holds. */
export interface ListItem {
  lines: Inline[][];
  lists: ListBlock[];
}

export interface ListBlock {
  type: 'list';
  ordered: boolean;
  /** The number of the first item of a numbered list (the others follow). */
  start: number;
  items: ListItem[];
}

export type Block =
  | { type: 'heading'; level: 1 | 2 | 3 | 4 | 5 | 6; children: Inline[] }
  | { type: 'paragraph'; lines: Inline[][] }
  | ListBlock
  | { type: 'quote'; blocks: Block[] }
  | { type: 'code'; text: string }
  | { type: 'rule' };

/** Longer than any description (5000 characters is the limit): the reader never works on more. */
const MAX_LENGTH = 20_000;
const MAX_DEPTH = 4;
/** Longer than any address somebody links to: how far the end of one is looked for. */
const MAX_ADDRESS = 2_000;

/** The addresses a link may have: nothing that runs (`javascript:`) or carries data (`data:`). */
export function safeHref(value: string): string | null {
  const href = value.trim();
  try {
    const url = new URL(href);
    return url.protocol === 'http:' || url.protocol === 'https:' || url.protocol === 'mailto:'
      ? url.href
      : null;
  } catch {
    return null;
  }
}

const isWord = (char: string | undefined) => char !== undefined && /[\p{L}\p{N}]/u.test(char);

/**
 * The index of the closing delimiter of an emphasis opened before `from`, or -1. Marks are read by runs: `**` inside an italic text is a
 * bold one's and does not close it, and of three marks in a row the last ones close the outer emphasis (`***both***`).
 */
function closing(text: string, delimiter: string, from: number): number {
  const char = delimiter[0]!;
  let index = text.indexOf(char, from);
  while (index !== -1) {
    let end = index + 1;
    while (text[end] === char) end += 1;
    const run = end - index;
    const before = text[index - 1];
    const intraword = char === '_' && isWord(text[end]);
    const closes = run >= delimiter.length && !(delimiter.length === 1 && run === 2);
    if (closes && before !== undefined && !/\s/.test(before) && before !== '\\' && !intraword) {
      return end - delimiter.length;
    }
    index = text.indexOf(char, end);
  }
  return -1;
}

/** An address typed as it is, from `from`: up to a space, without the punctuation of the sentence around it. */
const BARE_ADDRESS = /https?:\/\/[^\s<>]{1,2000}/iy;
/** What may stand before it, as in GitHub's Markdown: not a quote or an equals sign, so the address inside a tag typed by hand stays text. */
const BEFORE_ADDRESS = /[\s*_~(]/;
const ENDS_A_SENTENCE = '.,;:!?\'"*_~]';

function bareAddress(text: string, from: number): string | null {
  BARE_ADDRESS.lastIndex = from;
  const typed = BARE_ADDRESS.exec(text)?.[0];
  if (!typed) return null;
  // The bracket that closes a sentence goes too, unless the address opened one itself.
  const outside = typed.includes('(') ? ENDS_A_SENTENCE : `${ENDS_A_SENTENCE})`;
  let end = typed.length;
  while (outside.includes(typed[end - 1]!)) end -= 1;
  const address = typed.slice(0, end);
  return safeHref(address) ? address : null;
}

/** Where the address of a link ends: the bracket that closes it, the ones it holds left out. -1 when it is never closed. */
function closingBracket(text: string, from: number): number {
  let open = 0;
  const limit = Math.min(text.length, from + MAX_ADDRESS);
  for (let index = from; index < limit; index += 1) {
    if (text[index] === '\n') return -1;
    if (text[index] === '(') open += 1;
    if (text[index] === ')') {
      if (open === 0) return index;
      open -= 1;
    }
  }
  return -1;
}

function pushText(parts: Inline[], text: string) {
  if (text === '') return;
  const last = parts[parts.length - 1];
  if (last && last.type === 'text') last.text += text;
  else parts.push({ type: 'text', text });
}

/** `inLink`: the text of a link, in which no other link is made. */
export function parseInline(text: string, depth = 0, inLink = false): Inline[] {
  const parts: Inline[] = [];
  let i = 0;
  while (i < text.length) {
    const char = text[i]!;

    if (char === '\\' && i + 1 < text.length && /[\\`*_~[\]()#<>!+.-]/.test(text[i + 1]!)) {
      pushText(parts, text[i + 1]!);
      i += 2;
      continue;
    }

    if (char === '`') {
      // Code is closed by as many marks as opened it: ``a ` b`` holds one.
      let from = i + 1;
      while (text[from] === '`') from += 1;
      const marks = text.slice(i, from);
      let end = text.indexOf(marks, from);
      while (end !== -1 && text[end + marks.length] === '`') {
        while (text[end] === '`') end += 1;
        end = text.indexOf(marks, end);
      }
      if (end !== -1) {
        const code = text.slice(from, end);
        parts.push({ type: 'code', text: marks.length > 1 ? code.trim() : code });
        i = end + marks.length;
        continue;
      }
      pushText(parts, marks);
      i = from;
      continue;
    }

    if ((char === '*' || char === '_') && depth < MAX_DEPTH) {
      const double = text[i + 1] === char;
      const delimiter = double ? char + char : char;
      const opensWord = char === '_' && isWord(text[i - 1]);
      const next = text[i + delimiter.length];
      if (!opensWord && next !== undefined && !/\s/.test(next)) {
        const end = closing(text, delimiter, i + delimiter.length);
        if (end > i + delimiter.length) {
          const children = parseInline(text.slice(i + delimiter.length, end), depth + 1, inLink);
          parts.push({ type: double ? 'strong' : 'em', children });
          i = end + delimiter.length;
          continue;
        }
      }
    }

    if (char === '~' && text[i + 1] === '~' && depth < MAX_DEPTH) {
      const next = text[i + 2];
      const end = next !== undefined && !/[\s~]/.test(next) ? closing(text, '~~', i + 2) : -1;
      if (end !== -1) {
        parts.push({
          type: 'strike',
          children: parseInline(text.slice(i + 2, end), depth + 1, inLink),
        });
        i = end + 2;
        continue;
      }
    }

    if (char === '<' && !inLink) {
      const end = text.indexOf('>', i);
      const address = end === -1 || end - i > MAX_ADDRESS ? '' : text.slice(i + 1, end);
      const href = /\s/.test(address) ? null : safeHref(address);
      if (href) {
        parts.push({ type: 'link', href, children: [{ type: 'text', text: address }] });
        i = end + 1;
        continue;
      }
    }

    if (
      (char === 'h' || char === 'H') &&
      !inLink &&
      (i === 0 || BEFORE_ADDRESS.test(text[i - 1]!))
    ) {
      const address = bareAddress(text, i);
      if (address) {
        const href = safeHref(address)!;
        parts.push({ type: 'link', href, children: [{ type: 'text', text: address }] });
        i += address.length;
        continue;
      }
    }

    // An image is shown as its description: the platform never loads a picture an author pointed at.
    const image = char === '!' && text[i + 1] === '[';
    if ((char === '[' || image) && depth < MAX_DEPTH) {
      const open = image ? i + 1 : i;
      const mid = text.indexOf('](', open);
      const end = mid === -1 ? -1 : closingBracket(text, mid + 2);
      if (mid > open + 0 && end !== -1 && !text.slice(open + 1, mid).includes('\n')) {
        const label = text.slice(open + 1, mid);
        const href = safeHref(text.slice(mid + 2, end));
        if (image) {
          pushText(parts, label);
          i = end + 1;
          continue;
        }
        if (href && !inLink) {
          parts.push({ type: 'link', href, children: parseInline(label, depth + 1, true) });
          i = end + 1;
          continue;
        }
      }
    }

    pushText(parts, char);
    i += 1;
  }
  return parts;
}

// What a line holds is read by expressions with one way to match: `(.*?)\s*#*\s*$` tried every way to share out a run of spaces, and a
// title of 5000 characters kept the server busy for eight seconds each time the page was drawn.
const HEADING = /^(#{1,6})\s+(.*)$/;
const ITEM = /^( *)([-*+]|\d{1,9}[.)])( +)(.*)$/;
const RULE = /^\s{0,3}([-*_])(\s*\1){2,}\s*$/;
/** The marks that open a block of code; what follows them (the name of a language) is not shown, and holds no such mark. */
const FENCE = /^\s{0,3}(`{3,}(?=[^`]*$)|~{3,})/;
const QUOTE = /^\s{0,3}>\s?(.*)$/;

interface ItemLine {
  indent: number;
  ordered: boolean;
  number: number;
  text: string;
  /** The column its text starts at: what is under it and starts there or further belongs to it (the rule of Markdown). */
  content: number;
}

function itemOf(line: string | undefined): ItemLine | null {
  const match = line === undefined || RULE.test(line) ? null : ITEM.exec(line);
  if (!match) return null;
  const [, indent = '', mark = '', space = '', text = ''] = match;
  const ordered = mark.length > 1;
  return {
    indent: indent.length,
    ordered,
    number: ordered ? Number.parseInt(mark, 10) : 1,
    text,
    content: indent.length + mark.length + (space.length > 4 ? 1 : space.length),
  };
}

/** The list that starts at `from`, with the ones inside it, and the line after it. `floor`: the column under which a line belongs to
 * the list around this one; `outer`: where the text of the outermost item starts, for the rest of an item typed under it. */
function readList(
  lines: readonly string[],
  from: number,
  floor = 0,
  depth = 1,
  outer?: number,
): { list: ListBlock; next: number } {
  const first = itemOf(lines[from])!;
  const list: ListBlock = {
    type: 'list',
    ordered: first.ordered,
    start: first.number,
    items: [],
  };
  let content = Number.POSITIVE_INFINITY;
  let index = from;
  while (index < lines.length) {
    const line = lines[index]!;
    if (line.trim() === '') {
      // An empty line between two items does not end their list.
      let after = index + 1;
      while (after < lines.length && lines[after]!.trim() === '') after += 1;
      if (!itemOf(lines[after])) break;
      index = after;
      continue;
    }
    const item = itemOf(line);
    const last = list.items[list.items.length - 1];
    if (!item) {
      // The rest of an item, on a line of its own under its text.
      const rest = last && line.search(/\S/) >= (outer ?? content);
      if (
        !rest ||
        HEADING.test(line.trim()) ||
        QUOTE.test(line.trim()) ||
        FENCE.test(line.trim())
      ) {
        break;
      }
      last.lines.push(parseInline(line.trim()));
      index += 1;
      continue;
    }
    if (item.indent < floor) break;
    if (last && item.indent >= content && depth < MAX_DEPTH) {
      const inner = readList(lines, index, content, depth + 1, outer ?? content);
      last.lists.push(inner.list);
      index = inner.next;
      continue;
    }
    if (item.ordered !== list.ordered) break;
    list.items.push({ lines: [parseInline(item.text.trim())], lists: [] });
    // At the deepest level, what is deeper still stays an item of this list.
    if (depth < MAX_DEPTH) content = item.content;
    index += 1;
  }
  return { list, next: index };
}

/** The text of a heading, without the marks that may close it (`## Title ##`). */
function headingText(typed: string): string {
  const text = typed.trimEnd();
  let end = text.length;
  while (text[end - 1] === '#') end -= 1;
  return text.slice(0, end).trimEnd();
}

export function parseMarkdown(source: string, depth = 0): Block[] {
  const lines = source
    .slice(0, MAX_LENGTH)
    .replace(/\r\n?/g, '\n')
    .replace(/\t/g, '    ')
    .split('\n');
  const blocks: Block[] = [];
  let paragraph: string[] = [];

  const endParagraph = () => {
    if (paragraph.length > 0) {
      blocks.push({ type: 'paragraph', lines: paragraph.map((line) => parseInline(line.trim())) });
      paragraph = [];
    }
  };

  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index]!;

    const fence = FENCE.exec(line)?.[1];
    if (fence) {
      endParagraph();
      // Closed by as many of the same marks, or more, alone on their line.
      const closes = (other: string) => {
        const marks = other.trim();
        return marks.length >= fence.length && marks === fence[0]!.repeat(marks.length);
      };
      const code: string[] = [];
      index += 1;
      while (index < lines.length && !closes(lines[index]!)) {
        code.push(lines[index]!);
        index += 1;
      }
      blocks.push({ type: 'code', text: code.join('\n') });
      continue;
    }
    if (line.trim() === '') {
      endParagraph();
      continue;
    }
    const heading = HEADING.exec(line);
    if (heading) {
      endParagraph();
      blocks.push({
        type: 'heading',
        level: heading[1]!.length as 1 | 2 | 3 | 4 | 5 | 6,
        children: parseInline(headingText(heading[2]!)),
      });
      continue;
    }
    if (RULE.test(line)) {
      endParagraph();
      blocks.push({ type: 'rule' });
      continue;
    }
    if (QUOTE.test(line) && depth < MAX_DEPTH) {
      endParagraph();
      const quoted: string[] = [];
      while (index < lines.length && QUOTE.test(lines[index]!)) {
        quoted.push(QUOTE.exec(lines[index]!)![1]!);
        index += 1;
      }
      index -= 1;
      blocks.push({ type: 'quote', blocks: parseMarkdown(quoted.join('\n'), depth + 1) });
      continue;
    }
    if ((itemOf(line)?.indent ?? 4) < 4) {
      endParagraph();
      const { list, next } = readList(lines, index);
      blocks.push(list);
      index = next - 1;
      continue;
    }
    paragraph.push(line);
  }
  endParagraph();
  return blocks;
}
