import { getConfig } from '@/config';
import type { StaffForm } from './staff-form';

/** Whether the platform publishes the events on the intra 42: every event then carries the fields of the intra's form,
 * and none is confirmed without them. A setting of the events section, off until the BDE turns it on. */
export function intraPublicationEnabled(): boolean {
  return getConfig().events?.intraPublication === true;
}

/** The staff's own form, when that is how it receives the events; null when it answers on the platform (or nothing is published). */
export function staffForm(): StaffForm | null {
  const events = getConfig().events;
  if (!events?.intraPublication || events.staffDelivery !== 'form') return null;
  return events.staffForm ?? null;
}
