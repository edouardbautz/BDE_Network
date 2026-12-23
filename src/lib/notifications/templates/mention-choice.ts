import { mentionRanges, spell, type MentionToken } from './mentions';

/**
 * "Whom to mention?" as boxes: a box that is ticked is a mention spelled in the message above the card, so the boxes and the text
 * are one thing and cannot disagree.
 */

export const isMentioned = (source: string, token: MentionToken): boolean =>
  mentionRanges(source).some((range) => spell(range.token) === spell(token));

/** Ticks or clears a box: the mention goes after the ones the message starts with, and every place that spells it is cleared. */
export function withMention(source: string, token: MentionToken, on: boolean): string {
  if (on) {
    if (isMentioned(source, token)) return source;
    let head = 0;
    for (const range of mentionRanges(source)) {
      if (source.slice(head, range.start).trim() !== '') break;
      head = range.end;
    }
    const before = source.slice(0, head).trim();
    const after = source.slice(head).replace(/^ +/, '');
    const glue = after === '' || after.startsWith('\n') ? '' : ' ';
    return `${before}${before && ' '}${spell(token)}${glue}${after}`;
  }
  let out = '';
  let last = 0;
  for (const range of mentionRanges(source)) {
    if (spell(range.token) !== spell(token)) continue;
    out += source.slice(last, range.start);
    last = range.end;
    // the space that separated it from its neighbour goes with it
    if ((out === '' || /\s$/.test(out)) && source[last] === ' ') last += 1;
    else if (source[last] === '\n') out = out.replace(/ $/, '');
  }
  return (out + source.slice(last)).trim();
}
