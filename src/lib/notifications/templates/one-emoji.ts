const KEYCAP = /^[0-9#*]️?⃣$/u;

/** One emoji, and nothing else: a picture, a flag or a keycap, however many code points it is made of. */
export function isOneEmoji(value: string): boolean {
  if (value.length === 0 || value.length > 16) return false;
  const graphemes = [...new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(value)];
  if (graphemes.length !== 1) return false;
  return (
    KEYCAP.test(value) ||
    /\p{Extended_Pictographic}/u.test(value) ||
    /\p{Regional_Indicator}/u.test(value)
  );
}
