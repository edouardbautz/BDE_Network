import { describe, expect, it } from 'vitest';
import { buildEventEmbed } from '@/lib/events/discord-embed';
import { buildEventEmail } from '@/lib/events/email';
import { intraChangeLines } from '@/lib/events/intra-facts';
import type { IntraContent } from '@/lib/events/intra-request';
import type { NotificationEventData } from '@/lib/events/messages';
import { buildEventSlack } from '@/lib/events/slack-blocks';
import { neutralizeEmbedForDiscord } from './sanitize';
import { fitSlackPayload } from './slack-blocks';
import { getNotificationTranslate } from './translate';

/**
 * The description of an event, which is written in Markdown, as each channel shows it (`__golden__/description.json`, a file of its own
 * so that the references of the plain descriptions stay as they were): a rich one, one written to do harm, and one longer than a
 * message shows. Below, what must hold whatever the references say.
 */

const NOW = new Date('2026-10-08T12:00:00Z');
const PARIS = 'Europe/Paris';
const BRAND = { name: 'BDE Nice', accent: '#2f5bea' };

const RICH = `## Au programme
Un **DJ set**, un _buffet_ et ~~la pluie~~ le soleil.
Code d'entrée : \`42-NICE\`

- Boissons
  - Jus
  - Sodas
- Snacks

1. Arriver
2. Danser

> Venez **nombreux** !

---

### Infos
[Billetterie](https://billets.example/bde_nice?a=1&b=2), bde@example.org ou [nous écrire](mailto:bde@example.org)
https://plan.example/campus

\`\`\`
Bus 7  →  Campus
\`\`\``;

const HOSTILE = `## <script>alert(1)</script>
**<img src=x onerror=alert(1)>** [clic](javascript:alert(1)) [data](data:text/html,<b>x</b>)
[**<svg onload=alert(1)>**](https://evil.example/"onmouseover="alert(1)) <https://evil.example/'x>
![pixel](https://evil.example/pixel.png)
[https://intra.42.fr](https://evil.example/login)

- @everyone <!channel> <@123> <@&456>
> </td></table><style>*{display:none}</style>

\`</code><script>x</script>\`

~~~
</td><script>alert(1)</script> \`\`\` @here
~~~`;

const LONG = `**${'Un texte très long. '.repeat(70).trim()}**`;

const event = (description: string): NotificationEventData => ({
  eventId: 'evt1',
  title: 'Soirée',
  description,
  location: 'Foyer',
  categoryLabel: 'Soirée',
  categoryColor: '#db2777',
  assigneeNames: [],
  start: new Date('2026-10-10T18:00:00Z'),
  end: new Date('2026-10-10T21:30:00Z'),
  repeat: null,
  url: 'https://bde.example.fr/fr/events/evt1',
});

const template = {
  items: {
    order: 'custom' as const,
    list: [{ id: 'text:a' as const, enabled: true, text: 'Lisez : {description}' }],
  },
};

async function drawn(description: string, context = {}) {
  const t = await getNotificationTranslate('fr', 'events.notifications');
  const data = event(description);
  const email = buildEventEmail('confirmed', data, t, 'fr', PARIS, BRAND, undefined, context);
  // as the adapters post them
  const embed = neutralizeEmbedForDiscord(
    buildEventEmbed('confirmed', data, t, PARIS, NOW, context),
  );
  const slack = fitSlackPayload(buildEventSlack('confirmed', data, t, 'fr', PARIS, BRAND, context));
  return {
    discord: (embed.description ?? '').split('\n'),
    slack: slack.blocks.flatMap((block) =>
      block.type === 'section' && block.text ? [block.text.text.split('\n')] : [],
    ),
    email: { html: email.html.split('\n'), text: email.text.split('\n') },
  };
}

const page = (html: string[]) => new DOMParser().parseFromString(html.join('\n'), 'text/html');

describe('the description of an event in the messages', () => {
  it('is drawn as the references say', async () => {
    const out = { rich: await drawn(RICH), hostile: await drawn(HOSTILE), long: await drawn(LONG) };
    await expect(JSON.stringify(out, null, 2)).toMatchFileSnapshot('./__golden__/description.json');
  });

  it('shows no mark of the Markdown in an e-mail, in either version', async () => {
    const { email } = await drawn(RICH);
    const body = page(email.html).body;
    for (const shown of [body.textContent ?? '', email.text.join('\n')]) {
      expect(shown).not.toMatch(/\*\*|##|~~|`|\]\(|^- /m);
      expect(shown).toContain('Au programme');
    }
    expect(body.querySelector('h3')?.textContent).toBe('Au programme');
    expect([...body.querySelectorAll('strong')].map((el) => el.textContent)).toEqual([
      'DJ set',
      'nombreux',
    ]);
    expect(body.querySelectorAll('ul li')).toHaveLength(4);
    expect(body.querySelectorAll('ol li')).toHaveLength(2);
    expect(email.text).toContain('Un DJ set, un buffet et la pluie le soleil.');
  });

  it('can be read in the dark theme: every text and ground has a class the dark theme changes', async () => {
    const { email } = await drawn(RICH);
    for (const element of page(email.html).body.querySelectorAll<HTMLElement>(
      'h2,h3,h4,p,li,a:not(.btn),code',
    )) {
      expect(element.className).toMatch(/t-main|t-muted|bg-page/);
    }
  });

  it('makes nothing of what a member typed but text and links that open a page or a mail', async () => {
    const { email } = await drawn(HOSTILE);
    const document = page(email.html);
    expect(document.querySelectorAll('script,svg,iframe,img,form,object')).toHaveLength(0);
    expect(document.querySelectorAll('style')).toHaveLength(1); // the layout's own
    for (const element of document.querySelectorAll('*')) {
      expect(element.getAttributeNames().filter((name) => name.startsWith('on'))).toEqual([]);
    }
    for (const link of document.querySelectorAll('a')) {
      expect(link.getAttribute('href')).toMatch(/^(https?|mailto):/);
    }
    expect(email.html.join('')).not.toMatch(/href="(javascript|data):/i);
  });

  it('pings nobody and hides no address behind words, on Discord and on Slack', async () => {
    const { discord, slack } = await drawn(HOSTILE);
    const card = discord.join('\n');
    const message = JSON.stringify(slack);
    for (const out of [card, message]) {
      expect(out).not.toMatch(/@(everyone|here)/);
      expect(out).not.toMatch(/<(?!!date\^\d+\^)[!@#]/); // but the dates the platform writes
      expect(out).toContain('https://intra.42.fr (https://evil.example/login)');
    }
    expect(card).not.toMatch(/\[[^\]]*\]\([^)]*\)/); // the link of Discord; Slack has none of that form
  });

  it('has no mark left open when it is cut', async () => {
    const { discord, slack, email } = await drawn(LONG);
    expect(discord.find((line) => line.startsWith('> '))).toMatch(/^> \*\*Un texte.*…\*\*$/);
    expect(slack[0]?.[0]).toMatch(/^\*Un texte.*…\*$/);
    expect(email.text.join('\n')).not.toContain('**');
  });

  it('is without its marks where a template writes {description}', async () => {
    const { discord, slack, email } = await drawn('**Gras** [ici](https://a.example/)', {
      template,
    });
    for (const out of [discord.join('\n'), JSON.stringify(slack), email.text.join('\n')]) {
      expect(out).toContain('Lisez : Gras ici (https://a.example/)');
    }
  });

  it('is quoted without its marks when it changed on the intra, unless they are the change', async () => {
    const t = await getNotificationTranslate('fr', 'events.notifications');
    const content = (description: string): IntraContent => ({
      title: 'Soirée',
      description,
      location: 'Foyer',
      fields: {
        organizerLogin: 'cmartin',
        audience: 'BOTH',
        maxPeople: 60,
        waitingList: true,
        kind: 'Association',
        unsubscribeHours: 24,
        keywords: ['bde'],
      },
      dates: [],
    });
    const change = (before: string, after: string) =>
      intraChangeLines(content(before), content(after), t, PARIS).join('\n');
    expect(change('## Avant', '**Après**')).toMatch(/Avant.*Après/);
    expect(change('## Avant', '**Après**')).not.toMatch(/#|\*/);
    expect(change('Pareil', '**Pareil**')).toContain('**Pareil**');
  });
});
