import { addDays, fromLocalDateTime, toLocalDateTime } from '@/lib/events/time';

/** An event that does not exist, for the training pages. */
export interface ExampleEvent {
  id: string;
  title: string;
  description: string;
  location: string;
  author: string;
  login: string;
  start: Date;
  end: Date;
  proposedAt: Date;
}

const EXAMPLES = [
  { id: 'games', days: 5, hour: 19, author: 'Camille Martin', login: 'cmartin' },
  { id: 'climbing', days: 9, hour: 14, author: 'Sacha Petit', login: 'spetit' },
] as const;

/** `t` reads `tutorial.examples`. */
export function exampleEvents(
  t: (key: `${(typeof EXAMPLES)[number]['id']}.${'title' | 'description' | 'location'}`) => string,
  now: Date,
  timeZone: string,
): ExampleEvent[] {
  const today = toLocalDateTime(now, timeZone);
  return EXAMPLES.map(({ id, days, hour, author, login }) => {
    const at = (hours: number) =>
      fromLocalDateTime({ ...addDays(today, days), hour: hours, minute: 0 }, timeZone);
    return {
      id: `example-${id}`,
      title: t(`${id}.title`),
      description: t(`${id}.description`),
      location: t(`${id}.location`),
      author,
      login,
      start: at(hour),
      end: at(hour + 3),
      proposedAt: now,
    };
  });
}
