import type { NotificationEvent } from '@/config/schema';
import { isTickable, setCell, type Configured } from '@/lib/setup/notification-matrix';
import type { NotificationMatrix } from '@/lib/setup/notifications';
import type { NotificationStyle } from './style';

/**
 * The recommended configuration, in one click: every notification on every channel that is set up, the details shown, in the colour of the BDE,
 * mentioning the people each message concerns and nobody else. It only fills the page in: nothing is written before Save.
 */

export const RECOMMENDED_STYLE: NotificationStyle = {
  tone: 'detailed',
  color: 'bde',
  emoji: 'each',
  mention: true,
};

/** The signature is the BDE's own words: kept. */
export const recommendedStyle = (current: NotificationStyle): NotificationStyle => ({
  ...RECOMMENDED_STYLE,
  ...(current.signature && { signature: current.signature }),
});

/** Every box that can be ticked, in the rows shown; what the page does not show is left as it is. */
export function recommendedMatrix(
  matrix: NotificationMatrix,
  rows: readonly NotificationEvent[],
  configured: Configured,
): NotificationMatrix {
  let next = matrix;
  for (const row of rows) {
    for (const channel of ['discord', 'slack', 'email'] as const) {
      if (isTickable(row, channel, configured)) next = setCell(next, row, channel, true);
    }
  }
  return next;
}
