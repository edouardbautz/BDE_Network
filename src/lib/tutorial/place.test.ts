import { describe, expect, it } from 'vitest';
import { phoneSide, placeCard, type Box } from './place';

const CARD = { width: 340, height: 200 };
const SCREEN = { width: 1280, height: 900 };

const covers = (target: Box, card: { top: number; left: number }) =>
  card.left < target.left + target.width &&
  target.left < card.left + CARD.width &&
  card.top < target.top + target.height &&
  target.top < card.top + CARD.height;

describe('where the card stands', () => {
  it.each<[string, Box, { top: number; left: number }]>([
    [
      'beside an entry of the rail',
      { top: 100, left: 16, width: 64, height: 60 },
      { top: 100, left: 98 },
    ],
    [
      'under a button at the top',
      { top: 40, left: 900, width: 160, height: 44 },
      { top: 102, left: 900 },
    ],
    [
      'over a button at the bottom',
      { top: 800, left: 500, width: 160, height: 44 },
      { top: 582, left: 500 },
    ],
    [
      'inside the screen, on the right',
      { top: 40, left: 1200, width: 60, height: 44 },
      { top: 102, left: 928 },
    ],
    [
      'on the left of what is as high as the screen',
      { top: 20, left: 600, width: 400, height: 860 },
      { top: 20, left: 242 },
    ],
  ])('%s', (_where, target, expected) => {
    expect(placeCard(target, CARD, SCREEN)).toEqual(expected);
  });

  it('is in the corner when there is nothing to show, or no room', () => {
    const corner = { top: 688, left: 928 };
    expect(placeCard(null, CARD, SCREEN)).toEqual(corner);
    expect(placeCard({ top: 0, left: 0, width: 1280, height: 900 }, CARD, SCREEN)).toEqual(corner);
  });

  it('never lies on a button, wherever it is', () => {
    for (let top = 0; top <= 856; top += 40)
      for (let left = 0; left <= 1100; left += 50) {
        const target = { top, left, width: 160, height: 44 };
        const card = placeCard(target, CARD, SCREEN);
        expect(covers(target, card), JSON.stringify({ target, card })).toBe(false);
        expect(card.left).toBeGreaterThanOrEqual(0);
        expect(card.left + CARD.width).toBeLessThanOrEqual(SCREEN.width);
        expect(card.top + CARD.height).toBeLessThanOrEqual(SCREEN.height);
      }
  });

  it('is, on a phone, on the half where the element is not', () => {
    expect(phoneSide({ top: 100, left: 0, width: 10, height: 10 }, 844)).toBe('bottom');
    expect(phoneSide({ top: 700, left: 0, width: 10, height: 10 }, 844)).toBe('top');
    expect(phoneSide(null, 844)).toBe('bottom');
  });
});
