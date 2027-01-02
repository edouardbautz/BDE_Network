// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { neutralizeEmbedForDiscord } from '@/lib/notifications/sanitize';
import { getNotificationTranslate } from '@/lib/notifications/translate';
import type { SaidField } from './staff-content';
import { buildEventEmbed } from './discord-embed';
import { buildEventEmail } from './email';
import { intraChangeLines, intraFacts, intraFieldLines } from './intra-facts';
import type { IntraContent } from './intra-request';
import type { NotificationEventData } from './messages';
import { buildEventSlack } from './slack-blocks';

/**
 * The questions of the staff's form come from a page, a file or another BDE: in a message they are words, like what a member types. A
 * mention notifies nobody, a link leads nowhere, a tag is text, in the label of a field as in its answer.
 */
const HOSTILE =
  '@everyone <!channel> <@123456789012345678> [Billets](https://evil.example) <b onclick=x>gras</b> {bde}';

const BRAND = { name: 'BDE Nice', accent: '#2f5bea' };

const field = (id: string, label: string, value: string): SaidField =>
  ({ id, label, type: 'shortText', value }) as SaidField;
const content = (value: string): IntraContent => ({
  title: 'Jeux',
  fields: [field('a', HOSTILE, value), field('b', `${HOSTILE} bis`, HOSTILE)],
  dates: [{ start: '2027-02-10T17:00:00.000Z', end: '2027-02-10T19:00:00.000Z' }],
});
const data = (intra: NotificationEventData['intra']): NotificationEventData => ({
  eventId: 'evt',
  title: 'Jeux',
  description: 'Une soirée',
  location: 'Foyer',
  categoryLabel: 'Jeux',
  categoryColor: '#db2777',
  assigneeNames: [],
  start: new Date('2027-02-10T17:00:00Z'),
  end: new Date('2027-02-10T19:00:00Z'),
  repeat: null,
  url: 'https://bde.example.fr/fr/events/evt',
  intra,
});

describe('the words of the staff’s form in a message', async () => {
  const t = await getNotificationTranslate('fr', 'events.notifications');
  const now = new Date('2027-02-01T12:00:00Z');
  const zone = 'Europe/Paris';
  const cases = [
    ['intraRequested', intraFacts({ fields: intraFieldLines(content(HOSTILE), t) })],
    [
      'intraChanged',
      intraFacts({ changes: intraChangeLines(content('avant'), content(HOSTILE), t, zone) }),
    ],
  ] as const;

  it.each(cases)('%s: notify nobody and lead nowhere on Discord', (kind, facts) => {
    const card = JSON.stringify(
      neutralizeEmbedForDiscord(buildEventEmbed(kind, data(facts), t, zone, now)),
    );
    expect(card).toContain('Billets');
    expect(card).not.toMatch(/@everyone|<@\d|<!channel>/);
    expect(card).not.toContain('](https://evil.example');
  });

  it.each(cases)('%s: are text on Slack', (kind, facts) => {
    const card = JSON.stringify(buildEventSlack(kind, data(facts), t, 'fr', zone, BRAND));
    expect(card).toContain('Billets');
    expect(card).not.toMatch(/<!channel>|<@\d|<b /);
  });

  it.each(cases)('%s: are text in an e-mail', (kind, facts) => {
    const { html } = buildEventEmail(kind, data(facts), t, 'fr', zone, BRAND);
    expect(html).toContain('Billets');
    expect(html).not.toMatch(/<b onclick|href="https:\/\/evil/);
  });
});
