/** Where the card of the tutorial stands beside the element it speaks of. Pure: rectangles in, a corner out. */
export interface Box {
  top: number;
  left: number;
  width: number;
  height: number;
}

const GAP = 18;
const EDGE = 12;

const clamp = (value: number, max: number) => Math.max(EDGE, Math.min(value, max));

/** Beside a narrow element (an entry of the rail), else under it, over it, or on its left; in the corner of the screen when nothing fits. */
export function placeCard(
  target: Box | null,
  card: { width: number; height: number },
  screen: { width: number; height: number },
): { top: number; left: number } {
  const maxTop = screen.height - card.height - EDGE;
  const maxLeft = screen.width - card.width - EDGE;
  if (target) {
    const beside = clamp(target.top, maxTop);
    const along = clamp(target.left, maxLeft);
    const right = target.left + target.width + GAP;
    if (target.left < screen.width / 4 && right <= maxLeft && target.width < screen.width / 4)
      return { top: beside, left: right };
    if (target.top + target.height + GAP <= maxTop)
      return { top: target.top + target.height + GAP, left: along };
    if (target.top - GAP - card.height >= EDGE)
      return { top: target.top - GAP - card.height, left: along };
    if (target.left - GAP - card.width >= EDGE)
      return { top: beside, left: target.left - GAP - card.width };
  }
  return { top: maxTop, left: maxLeft };
}

/** On a phone the card is as wide as the screen: at the top when the element is in the lower half, and the other way round. */
export const phoneSide = (target: Box | null, height: number): 'top' | 'bottom' =>
  target && target.top + target.height / 2 > height / 2 ? 'top' : 'bottom';
