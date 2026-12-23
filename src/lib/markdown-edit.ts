// What the buttons of the toolbar of a description do to its text: pure functions from (text, selection) to (text, selection), so that
// the component only has to apply the answer and the rules are tested without a browser. The text stays Markdown, what the reader of
// `lib/markdown.ts` understands and what is copied as it is; nothing here adds HTML or anything the reader would show differently.

export interface Edit {
  text: string;
  /** The selection after the change (start, end): what the person types next replaces it. */
  start: number;
  end: number;
}

export type Format =
  | 'bold'
  | 'italic'
  | 'strike'
  | 'heading1'
  | 'heading2'
  | 'heading3'
  | 'bullets'
  | 'numbers'
  | 'indent'
  | 'outdent'
  | 'quote'
  | 'code'
  | 'link';

/** The words put in when nothing is selected, in the language of the interface. */
export interface Placeholders {
  bold: string;
  italic: string;
  strike: string;
  code: string;
  quote: string;
  item: string;
  heading: string;
  link: string;
}

const MARKS = { bold: '**', italic: '*', strike: '~~' } as const;
/** A bullet or a number at the start of a line: what is before it, the mark, its spaces. */
const LIST_MARK = /^( *)([-*+]|\d+[.)])( +)/;
const HEADING_MARK = /^#{1,6} /;
const HEADINGS = { heading1: '# ', heading2: '## ', heading3: '### ' } as const;
const QUOTE_MARK = /^> ?/;
const FENCE = '```';
const ADDRESS = /^(?:https?:\/\/|mailto:)\S+$/i;

/** The selection, kept inside the text (a textarea gives numbers that are, but a caller may not). */
function within(text: string, start: number, end: number): [number, number] {
  const low = Math.max(0, Math.min(start, end, text.length));
  const high = Math.max(0, Math.min(Math.max(start, end), text.length));
  return [low, high];
}

/**
 * Bold, italic, struck and code: put the marks around the selection (or around a word to type, selected, when there is none); when the selection is
 * already inside such marks, take them off.
 */
function wrap(text: string, start: number, end: number, mark: string, placeholder: string): Edit {
  const length = mark.length;
  const selected = text.slice(start, end);
  // an italic mark that is half of a bold one is not an italic mark
  const alone = (at: number, side: 'before' | 'after') =>
    mark !== '*' || text[side === 'before' ? at - 1 : at + length] !== '*';

  // the marks are just outside the selection: take them off
  if (
    selected !== '' &&
    text.slice(start - length, start) === mark &&
    text.slice(end, end + length) === mark &&
    alone(start - length, 'before') &&
    alone(end, 'after')
  ) {
    return {
      text: text.slice(0, start - length) + selected + text.slice(end + length),
      start: start - length,
      end: end - length,
    };
  }
  // the marks are inside the selection: take them off
  if (
    selected.length > 2 * length &&
    selected.startsWith(mark) &&
    selected.endsWith(mark) &&
    (mark !== '*' || (selected[length] !== '*' && selected[selected.length - length - 1] !== '*'))
  ) {
    const inner = selected.slice(length, selected.length - length);
    return {
      text: text.slice(0, start) + inner + text.slice(end),
      start,
      end: start + inner.length,
    };
  }

  const body = selected === '' ? placeholder : selected;
  const next = text.slice(0, start) + mark + body + mark + text.slice(end);
  return { text: next, start: start + length, end: start + length + body.length };
}

/** The lines the selection touches, from the start of the first to the end of the last. */
function linesAround(text: string, start: number, end: number): { from: number; to: number } {
  const from = text.lastIndexOf('\n', start - 1) + 1;
  // a selection that ends at the very start of a line does not touch that line
  const last = end > start && text[end - 1] === '\n' ? end - 1 : end;
  const found = text.indexOf('\n', last);
  return { from, to: found === -1 ? text.length : found };
}

/**
 * A bullet, a number or a heading at the start of every line selected. A second click on the same button takes it off; another kind of
 * list (or heading) is replaced, never stacked. Empty lines are left alone, except when there is nothing else.
 */
function prefixLines(
  text: string,
  start: number,
  end: number,
  kind: 'bullets' | 'numbers' | keyof typeof HEADINGS,
  placeholder: string,
): Edit {
  const { from, to } = linesAround(text, start, end);
  const lines = text.slice(from, to).split('\n');
  const filled = lines.filter((line) => line.trim() !== '');
  if (filled.length === 0) {
    const mark = kind === 'bullets' ? '- ' : kind === 'numbers' ? '1. ' : HEADINGS[kind];
    const inserted = `${mark}${placeholder}`;
    const next = text.slice(0, from) + inserted + text.slice(to);
    return { text: next, start: from + mark.length, end: from + inserted.length };
  }

  const same = (line: string) =>
    kind === 'bullets'
      ? /^ *[-*+] /.test(line)
      : kind === 'numbers'
        ? /^ *\d+[.)] /.test(line)
        : line.startsWith(HEADINGS[kind]);
  // what is there already, of either sort, goes: a line is a bullet, a number or a heading, never two of them
  const strip = (line: string) => line.replace(HEADING_MARK, '').replace(LIST_MARK, '');
  // A line inside a list stays at its level when the kind of list changes: moved by as much as the marks above it grew or shrank.
  const levels: { was: number; is: number; width: number; number: number }[] = [];
  const off = filled.every(same);
  const changed = lines.map((line) => {
    if (line.trim() === '') return line;
    const bare = strip(line);
    if (off) return bare;
    if (kind !== 'bullets' && kind !== 'numbers') return `${HEADINGS[kind]}${bare}`;
    const was = LIST_MARK.exec(line)?.[1]?.length ?? 0;
    while (levels.length > 0 && levels[levels.length - 1]!.was > was) levels.pop();
    let level = levels[levels.length - 1];
    if (level?.was !== was) {
      // The first line keeps its place; one deeper than the line above goes under its text.
      level = { was, is: level ? level.is + level.width : was, width: 0, number: 0 };
      levels.push(level);
    }
    level.number += 1;
    const mark = kind === 'bullets' ? '- ' : `${level.number}. `;
    level.width = mark.length;
    return `${' '.repeat(level.is)}${mark}${bare}`;
  });
  const replaced = changed.join('\n');
  const next = text.slice(0, from) + replaced + text.slice(to);
  return { text: next, start: from, end: from + replaced.length };
}

interface ListLine {
  indent: number;
  /** Where its text starts: a line that starts there or further is inside it. */
  content: number;
  number: number | null;
}

function listLine(line: string | undefined): ListLine | null {
  const match = line === undefined ? null : LIST_MARK.exec(line);
  if (!match) return null;
  const [whole, indent = '', mark = ''] = match;
  return {
    indent: indent.length,
    content: whole.length,
    number: mark.length > 1 ? Number.parseInt(mark, 10) : null,
  };
}

/** The line of the list above `index` that a line at `indent` stands under: the one it follows (a sibling), or the one it is in. */
function above(lines: readonly string[], index: number, indent: number): ListLine | null {
  for (let at = index - 1; at >= 0; at -= 1) {
    const line = listLine(lines[at]);
    if (line && line.indent <= indent) return line;
    if (!line && lines[at]!.trim() !== '' && !lines[at]!.startsWith(' ')) return null;
  }
  return null;
}

/**
 * Puts the lines selected inside the item above them, or takes them out of the one they are in. They move together, and a number that
 * changes list is counted again. A line that is not in a list yet becomes a bullet: it is what "inside a list" starts with. `null`:
 * there is nothing to move under, or out of.
 */
function moveInList(
  text: string,
  start: number,
  end: number,
  way: 'indent' | 'outdent',
  placeholder: string,
): Edit | null {
  const { from, to } = linesAround(text, start, end);
  const lines = text.split('\n');
  const first = text.slice(0, from).split('\n').length - 1;
  const last = first + text.slice(from, to).split('\n').length - 1;
  const selected = lines.slice(first, last + 1);
  if (way === 'indent' && !selected.some((line) => listLine(line))) {
    return prefixLines(text, start, end, 'bullets', placeholder);
  }

  let shift = 0;
  for (let at = first; at <= last; at += 1) {
    const line = listLine(lines[at]);
    if (!line) continue;
    if (shift === 0) {
      const over = above(lines, at, line.indent);
      if (way === 'indent') {
        // Already as deep as it can be under the item above, or the first of its list: the next one may move.
        if (!over || over.content <= line.indent) continue;
        shift = over.content - line.indent;
      } else {
        if (line.indent === 0) continue;
        const parent =
          over && over.content <= line.indent ? over : above(lines, at, line.indent - 1);
        shift = (parent?.indent ?? 0) - line.indent;
      }
    }
    const indent = Math.max(0, line.indent + shift);
    let moved = ' '.repeat(indent) + lines[at]!.slice(line.indent);
    if (line.number !== null) {
      const over = above(lines, at, indent);
      const sibling = over && over.content > indent ? over.number : null;
      moved = moved.replace(/\d+/, String((sibling ?? 0) + 1));
    }
    lines[at] = moved;
  }
  if (shift === 0) return null;
  const replaced = lines.slice(first, last + 1).join('\n');
  return {
    text: text.slice(0, from) + replaced + text.slice(to),
    start: from,
    end: from + replaced.length,
  };
}

/** `> ` at the start of every line selected, the empty ones between them too (a quote stops at a line that has none), or off. */
function quote(text: string, start: number, end: number, placeholder: string): Edit {
  const { from, to } = linesAround(text, start, end);
  const lines = text.slice(from, to).split('\n');
  if (lines.every((line) => line.trim() === '')) {
    const next = `${text.slice(0, from)}> ${placeholder}${text.slice(to)}`;
    return { text: next, start: from + 2, end: from + 2 + placeholder.length };
  }
  const off = lines.every((line) => QUOTE_MARK.test(line));
  const replaced = lines
    .map((line) => (off ? line.replace(QUOTE_MARK, '') : `> ${line}`.trimEnd()))
    .join('\n');
  return {
    text: text.slice(0, from) + replaced + text.slice(to),
    start: from,
    end: from + replaced.length,
  };
}

/** Code: marks around a few words, a block of its own for several lines or on an empty line. Pressed again, it goes. */
function code(text: string, start: number, end: number, placeholder: string): Edit {
  const { from, to } = linesAround(text, start, end);
  const area = text.slice(from, to);
  if (!area.includes('\n') && area.trim() !== '') {
    // code that holds a mark is closed by two
    return wrap(text, start, end, text.slice(start, end).includes('`') ? '``' : '`', placeholder);
  }
  const lines = area.split('\n');
  const isFence = (line: string | undefined) => line !== undefined && /^`{3,}[^`]*$/.test(line);
  if (lines.length > 2 && isFence(lines[0]) && isFence(lines[lines.length - 1])) {
    const inner = lines.slice(1, -1).join('\n');
    return {
      text: text.slice(0, from) + inner + text.slice(to),
      start: from,
      end: from + inner.length,
    };
  }
  const before = text
    .slice(0, Math.max(0, from - 1))
    .split('\n')
    .pop();
  const after = text.slice(to + 1).split('\n')[0];
  if (from > 0 && isFence(before) && isFence(after)) {
    const head = text.slice(0, from - 1 - before!.length);
    return {
      text: head + area + text.slice(to + 1 + after!.length),
      start: head.length,
      end: head.length + area.length,
    };
  }
  const body = area.trim() === '' ? placeholder : area;
  // More marks than any the code holds: they would close it.
  const longest = Math.max(0, ...(body.match(/`+/g) ?? []).map((marks) => marks.length));
  const fence = longest < FENCE.length ? FENCE : '`'.repeat(longest + 1);
  const at = from + fence.length + 1;
  return {
    text: `${text.slice(0, from)}${fence}\n${body}\n${fence}${text.slice(to)}`,
    start: at,
    end: at + body.length,
  };
}

/**
 * A link: `[the text](https://)` with the address selected to be typed over, or, when the selection is an address, `[text](address)` with
 * the text selected. Nothing selected: a word to type and an address to type.
 */
function link(text: string, start: number, end: number, placeholder: string): Edit {
  const selected = text.slice(start, end);
  if (ADDRESS.test(selected)) {
    const next = `${text.slice(0, start)}[${placeholder}](${selected})${text.slice(end)}`;
    return { text: next, start: start + 1, end: start + 1 + placeholder.length };
  }
  const label = selected === '' ? placeholder : selected;
  const address = 'https://';
  const next = `${text.slice(0, start)}[${label}](${address})${text.slice(end)}`;
  const at = start + label.length + 3;
  return { text: next, start: at, end: at + address.length };
}

/**
 * What a button does. `null` when there is nothing to change (a line that cannot go deeper in its list), or when the result would be longer
 * than the field allows (the field refuses it: nothing changes, instead of a text that the server would cut).
 */
export function applyFormat(
  format: Format,
  text: string,
  selectionStart: number,
  selectionEnd: number,
  placeholders: Placeholders,
  maxLength = Number.POSITIVE_INFINITY,
): Edit | null {
  const [start, end] = within(text, selectionStart, selectionEnd);
  let edit: Edit | null;
  switch (format) {
    case 'bold':
      edit = wrap(text, start, end, MARKS.bold, placeholders.bold);
      break;
    case 'italic':
      edit = wrap(text, start, end, MARKS.italic, placeholders.italic);
      break;
    case 'strike':
      edit = wrap(text, start, end, MARKS.strike, placeholders.strike);
      break;
    case 'code':
      edit = code(text, start, end, placeholders.code);
      break;
    case 'quote':
      edit = quote(text, start, end, placeholders.quote);
      break;
    case 'bullets':
    case 'numbers':
      edit = prefixLines(text, start, end, format, placeholders.item);
      break;
    case 'indent':
    case 'outdent':
      edit = moveInList(text, start, end, format, placeholders.item);
      break;
    case 'heading1':
    case 'heading2':
    case 'heading3':
      edit = prefixLines(text, start, end, format, placeholders.heading);
      break;
    case 'link':
      edit = link(text, start, end, placeholders.link);
      break;
  }
  if (!edit) return null;
  return edit.text.length > maxLength && edit.text.length > text.length ? null : edit;
}

/** The keys that go with Ctrl or Cmd, the ones of the usual chat applications. `code` is the place of a digit on the keyboard: with
 * Shift, the character it types is not the same from one keyboard to another. */
const SHORTCUTS: readonly { format: Format; key: string; shift?: true; code?: string }[] = [
  { format: 'bold', key: 'B' },
  { format: 'italic', key: 'I' },
  { format: 'strike', key: 'X', shift: true },
  { format: 'numbers', key: '7', shift: true, code: 'Digit7' },
  { format: 'bullets', key: '8', shift: true, code: 'Digit8' },
  { format: 'quote', key: '9', shift: true, code: 'Digit9' },
  { format: 'code', key: 'E' },
  { format: 'link', key: 'K' },
];

/** The shortcut of a button, for its hint: the key, and whether Shift goes with it. */
export const shortcutOf = (format: Format): { key: string; shift: boolean } | null => {
  const found = SHORTCUTS.find((shortcut) => shortcut.format === format);
  return found ? { key: found.key, shift: found.shift === true } : null;
};

/** The format a keyboard shortcut asks for, or null. */
export function shortcutFormat(event: {
  key: string;
  code?: string;
  ctrlKey: boolean;
  metaKey: boolean;
  altKey: boolean;
  shiftKey: boolean;
}): Format | null {
  if (!(event.ctrlKey || event.metaKey) || event.altKey) return null;
  const found = SHORTCUTS.find(
    (shortcut) =>
      (shortcut.shift === true) === event.shiftKey &&
      (shortcut.code ? shortcut.code === event.code : shortcut.key === event.key.toUpperCase()),
  );
  return found?.format ?? null;
}

/**
 * The smallest change from one text to another: where it starts, what is replaced and by what. A textarea edited by `insertText` keeps
 * its undo history (Ctrl+Z takes a button's work back), so what is typed into it is only the part that differs.
 */
export function difference(
  before: string,
  after: string,
): { from: number; to: number; insert: string } {
  let from = 0;
  const shortest = Math.min(before.length, after.length);
  while (from < shortest && before[from] === after[from]) from += 1;
  let tail = 0;
  while (
    tail < shortest - from &&
    before[before.length - 1 - tail] === after[after.length - 1 - tail]
  ) {
    tail += 1;
  }
  return { from, to: before.length - tail, insert: after.slice(from, after.length - tail) };
}
