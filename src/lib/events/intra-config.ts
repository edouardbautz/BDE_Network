import { getConfig } from '@/config';
import type { StaffContext } from './intra-request';
import type { StaffForm } from './staff-form';
import type { StaffTemplate } from './staff-template';
import { defaultTemplate } from './staff-template-default';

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

/** What the staff asks for each event: the form the owners wrote, or the one every platform starts from. */
export function staffTemplate(): StaffTemplate {
  const { events, bde } = getConfig();
  return events?.form ?? defaultTemplate(bde.defaultLocale);
}

/** The form the events are asked, or null while the platform publishes nothing. */
export const askedTemplate = (): StaffTemplate | null =>
  intraPublicationEnabled() ? staffTemplate() : null;

/** Everything the content of a request is made with (`intra-request.ts`). */
export function staffContext(): StaffContext {
  const { events, bde } = getConfig();
  const labels = new Map(events?.categories.map(({ key, label }) => [key, label]));
  return {
    template: staffTemplate(),
    timeZone: bde.timezone,
    categoryLabel: (key) => labels.get(key) ?? key,
  };
}
