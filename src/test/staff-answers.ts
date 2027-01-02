import { saidFields, type IntraContent, type StaffContext } from '@/lib/events/staff-content';
import type { Answers } from '@/lib/events/staff-template';
import { defaultTemplate } from '@/lib/events/staff-template-default';

/** Answers to every question of the form a platform starts with. */
export const ANSWERS: Answers = {
  organizer: 'cmartin',
  audience: 'both',
  'max-people': 80,
  'waiting-list': true,
  kind: 'association',
  'unsubscribe-hours': 24,
  keywords: 'bde, soirée',
};

export const staffContextOf = (locale: 'fr' | 'en' = 'en'): StaffContext => ({
  template: defaultTemplate(locale),
  timeZone: 'Europe/Paris',
  categoryLabel: (key) => key,
});

/** What an event of these texts and answers says to the staff. */
export function contentWith(
  {
    title = 'Soirée',
    description = 'DJ set',
    location = 'Foyer',
    dates = [{ start: '2026-10-10T18:00:00.000Z', end: '2026-10-10T21:30:00.000Z' }],
  }: {
    title?: string;
    description?: string;
    location?: string;
    dates?: IntraContent['dates'];
  } = {},
  answers: Answers = {},
  context = staffContextOf(),
): IntraContent {
  const event = { title, description, location, categoryKey: 'soiree', authorLogin: 'cmartin' };
  return {
    title,
    fields: saidFields(
      { ...event, assignees: [], formAnswers: { ...ANSWERS, ...answers } },
      context,
    ),
    dates,
  };
}
