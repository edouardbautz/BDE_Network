import type { EditableText } from './edit';
import type { TemplateContent } from './types';

/**
 * Where the texts that can be clicked are in the picture of a notification. The picture is drawn by the code that draws the real message, with
 * one mark in place of each of the three texts: the page puts its own text, which can be edited, where the mark came out. So the page
 * never has to know where a channel puts a title. The marks are characters of the private use area, which nobody types.
 */
export const SLOTS: Readonly<Record<EditableText, string>> = {
  title: String.fromCharCode(0xe001),
  intro: String.fromCharCode(0xe002),
  footer: String.fromCharCode(0xe003),
};

const BY_MARK = new Map(
  (Object.entries(SLOTS) as Array<[EditableText, string]>).map(([field, mark]) => [mark, field]),
);
const MARKS = new RegExp(`([${Object.values(SLOTS).join('')}])`);

/** The template drawn with the marks: a sentence is always drawn, so that there is a place to write one. */
export const withSlots = (template: TemplateContent | undefined): TemplateContent => ({
  ...template,
  ...SLOTS,
});

/** A drawn text cut at the marks: words, and the field of each mark. */
export function splitSlots(text: string): Array<{ text: string } | { field: EditableText }> {
  return text
    .split(MARKS)
    .filter((piece) => piece !== '')
    .map((piece) => {
      const field = BY_MARK.get(piece);
      return field ? { field } : { text: piece };
    });
}
