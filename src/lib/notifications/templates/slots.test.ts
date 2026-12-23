import { describe, expect, it } from 'vitest';
import { SLOTS, splitSlots, withSlots } from './slots';

describe('the marks of the texts that can be changed', () => {
  it('stand for the three texts, over what the notification says of them, and leave the rest', () => {
    expect(withSlots({ title: 'A', color: '#112233' })).toEqual({ ...SLOTS, color: '#112233' });
    expect(withSlots(undefined)).toEqual(SLOTS);
  });

  it('are found again in what was drawn, whatever is around them', () => {
    expect(splitSlots(`🎉 ${SLOTS.title}`)).toEqual([{ text: '🎉 ' }, { field: 'title' }]);
    expect(splitSlots(`${SLOTS.intro}\n${SLOTS.footer}`)).toEqual([
      { field: 'intro' },
      { text: '\n' },
      { field: 'footer' },
    ]);
    expect(splitSlots('words {title}')).toEqual([{ text: 'words {title}' }]);
    expect(splitSlots('')).toEqual([]);
  });
});
