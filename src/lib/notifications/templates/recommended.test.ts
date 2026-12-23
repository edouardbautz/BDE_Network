import { describe, expect, it } from 'vitest';
import { NOTIFICATION_EVENTS } from '@/config/schema';
import type { NotificationMatrix } from '@/lib/setup/notifications';
import { RECOMMENDED_STYLE, recommendedMatrix, recommendedStyle } from './recommended';
import { validateStyle } from './style';

const empty = Object.fromEntries(
  NOTIFICATION_EVENTS.map((event) => [event, []]),
) as unknown as NotificationMatrix;
const configured = { discord: true, slack: false, email: true };

describe('the recommended setup', () => {
  it('is a style the platform accepts, and keeps the words the BDE signs with', () => {
    expect(validateStyle(RECOMMENDED_STYLE)).toEqual({ ok: true, value: RECOMMENDED_STYLE });
    expect(recommendedStyle({ tone: 'fun', signature: 'Le bureau' })).toEqual({
      ...RECOMMENDED_STYLE,
      signature: 'Le bureau',
    });
    expect(recommendedStyle({})).not.toHaveProperty('signature');
  });

  it('ticks each notification shown on each channel that is linked, and that it can go to', () => {
    const next = recommendedMatrix(
      empty,
      ['eventReminder', 'eventApproved', 'memberRemoved'],
      configured,
    );
    expect(next.eventReminder).toEqual(['discord', 'email']);
    // a personal answer is an e-mail, and nobody writes to somebody who was removed
    expect(next.eventApproved).toEqual(['email']);
    expect(next.memberRemoved).toEqual(['discord']);
    // not on the page: left as it is
    expect(next.intraRequested).toEqual([]);
    expect(empty.eventReminder).toEqual([]);
  });
});
