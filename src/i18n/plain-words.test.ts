// @vitest-environment node
import { describe, expect, it } from 'vitest';
import en from '../../messages/en.json';
import fr from '../../messages/fr.json';

/**
 * The people who use the platform are not technical, and nobody explains it to them (docs/design.md, "Copywriting"). Two rules:
 * a page has ONE name, the same in the menu and at its head, and the words of those who build the platform are not on the pages.
 * A text that has to say one of them (what a menu of Discord is called, what a field of the mail server is) is listed with its reason.
 */

/** Every text of a catalog, with the path of its key. */
function texts(node: unknown, path = '', out: [string, string][] = []): [string, string][] {
  if (typeof node === 'string') out.push([path, node]);
  else if (node && typeof node === 'object') {
    for (const [key, value] of Object.entries(node))
      texts(value, path ? `${path}.${key}` : key, out);
  }
  return out;
}

const JARGON =
  /journal d'audit|audit (?:log|trail)|occurrences?(?![a-z])|récurrente?s?|recurring|administrat(?:eur|or)s?|modules?(?![a-z])|manifest|base de contrôle|test database|abonnement|subscription|webhooks?|SMTP|permissions?(?![a-z])|\bAPI\b/i;

/** Where a technical word is the right one: the place, and why. */
const ALLOWED: [RegExp, string][] = [
  [/^setup\.notifications\.(discord|slack)Help$/, 'the name of a menu of Discord and of Slack'],
  [/^templates\.home\.how\./, 'the name of a menu of Discord and of Slack'],
  [/^setup\.notifications\.smtpHost$/, 'the word the mail provider uses, after the plain one'],
  [/^setup\.errors\.(discord|slack|smtpHost)$/, 'the address shown as an example'],
  [/^setup\.errors\.smtpHostScheme$/, 'what was typed and has to go'],
  [/^settings\.secrets\./, 'for the person who runs the server, when its keys are lost'],
  [/^settings\.backups\.folder\./, 'for the person who runs the server, when a folder is refused'],
  [/^profile\.calendar\.(outlook|apple)$/, 'the name of a menu of Outlook and of Apple Calendar'],
];

const catalogs = { fr: texts(fr), en: texts(en) };

describe('the words of the pages are plain', () => {
  for (const [locale, all] of Object.entries(catalogs)) {
    it(`in the ${locale} catalog`, () => {
      const found = all.filter(
        ([path, text]) =>
          // `{module}` is the name of a variable, not a word anyone reads
          JARGON.test(text.replace(/\{[a-zA-Z]+/g, '')) &&
          !ALLOWED.some(([place]) => place.test(path)),
      );
      expect(found).toEqual([]);
    });
  }

  it('each exception is still used', () => {
    for (const [place, reason] of ALLOWED) {
      expect(
        Object.values(catalogs).some((all) =>
          all.some(([path, text]) => place.test(path) && JARGON.test(text)),
        ),
        reason,
      ).toBe(true);
    }
  });
});

describe('a page has one name', () => {
  for (const [locale, all] of Object.entries({ fr, en })) {
    it(`in the menu (short and long) and at its head, in the ${locale} catalog`, () => {
      const pages = {
        dashboard: all.dashboard.title,
        events: all.events.title,
        members: all.members.title,
        roles: all.roles.page.title,
        notifications: all.templates.page.title,
        settings: all.settings.title,
      };
      expect(Object.fromEntries(Object.keys(pages).map((id) => [id, all.nav.rail[id as keyof typeof pages]]))).toEqual(pages); // prettier-ignore
      expect(Object.fromEntries(Object.keys(pages).map((id) => [id, all.nav[id as keyof typeof pages]]))).toEqual(pages); // prettier-ignore
      // The pages that are a tab, or a line of the settings, carry the name of their page there too.
      expect(all.nav.tabs.eventsReview).toBe(all.events.review.title);
      expect(all.settings.list.lines.history).toBe(all.auditLog.title);
      expect(all.settings.list.lines.notifications).toBe(all.templates.page.title);
      // The page of the intra keeps a longer title: it says what is done there.
      expect(all.nav.eventsIntra).toBe(all.events.intra.list.title);
    });
  }
});
