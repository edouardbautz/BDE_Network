import type { Page } from '@playwright/test';
import { linkChannels, removeChannels, sql, tile } from './channels';
import { expect, test } from './fixtures';
import { atRest } from './rest';

/**
 * The Discord and Slack ids of the members (docs/design.md, "Asking for the ids"), in every engine, on a computer and on a phone:
 * - **the first sign-in**: after 42 and before the waiting page, a step asks the ids of the platforms the BDE posts on, and cannot be skipped;
 * - **a platform added later**, with a session already open: the next page has a window that cannot be closed (not by Escape, not by a click outside, not
 *   by going elsewhere) until the id is given, and it shows to an owner too, the one who has just added the platform;
 * - **the bypass**: taking the window out of the browser leaves nothing to use, because the server sends nothing else while an id is missing.
 * The ids are not checked for their shape only: the platform asks them for what follows (the account is then signed in, and the ids are in the database).
 */

const DISCORD_ID = '348291047563210241';
const SLACK_ID = 'U04ABCD1234';

const SIZES = [
  { name: 'a computer', viewport: { width: 1280, height: 900 } },
  { name: 'a phone', viewport: { width: 390, height: 800 } },
];

const resetIds = () => sql(`UPDATE "User" SET "discordUserId" = NULL, "slackUserId" = NULL`);
const idsOf = async (login: string) =>
  (await sql(`SELECT "discordUserId", "slackUserId" FROM "User" WHERE login = $1`, [login]))[0];

/** The owner links the BDE's channels (the platform of the suite has none): from then on the ids of these platforms are asked of everybody. */
const configure = linkChannels;

/** Whatever happened, the platform is left as it came: no channel, and nobody with an id. */
async function leaveAsFound() {
  await removeChannels();
  await resetIds();
}

const windowOf = (page: Page) => page.getByRole('alertdialog');

for (const size of SIZES) {
  test.describe(`the ids of the members, on ${size.name}`, () => {
    test('are asked at the first sign-in, before the waiting page, and the step cannot be skipped', async ({
      as,
    }) => {
      try {
        await configure(['discord', 'slack']);
        const page = await as('pending', { viewport: size.viewport });

        // wherever the account goes, the step is where it ends
        for (const path of ['/en', '/en/pending', '/en/dashboard', '/en/members']) {
          await page.goto(path);
          await expect(page).toHaveURL(/\/en\/identifiers$/);
        }
        await expect(page.getByRole('heading', { level: 1 })).toContainText('Welcome');
        await expect(page.getByText(/mention you in its notifications/)).toBeVisible();
        const discord = page.getByLabel('Your Discord id', { exact: true });
        const slack = page.getByLabel('Your Slack id', { exact: true });
        await expect(discord).toBeVisible();
        await expect(slack).toBeVisible();
        // the guide: open, and in the words of the device
        await expect(page.getByTestId('guide-discord')).toHaveAttribute('open', '');
        await expect(
          page.getByText(
            size.viewport.width < 600 ? /Long-press your name/ : /Right-click your name/,
          ),
        ).toBeVisible();
        await expect(page.getByRole('button', { name: 'Sign out' })).toBeVisible();

        // empty: refused, on each field, by the server
        await page.getByRole('button', { name: 'Continue' }).click();
        await expect(page.getByText('This id is required to continue.')).toHaveCount(2);
        await expect(page).toHaveURL(/\/en\/identifiers$/);

        // a mention, a name: refused, with a sentence that says what to paste
        await discord.fill('@everyone');
        await discord.blur();
        await expect(page.getByText(/paste the long number/)).toBeVisible();
        await slack.fill('<!channel>');
        await slack.blur();
        await expect(page.getByText(/paste the member ID/)).toBeVisible();
        await page.getByRole('button', { name: 'Continue' }).click();
        await expect(page).toHaveURL(/\/en\/identifiers$/);
        expect(await idsOf('qa-pending')).toEqual({ discordUserId: null, slackUserId: null });

        // good ids: saved, and on to the waiting page
        await discord.fill(DISCORD_ID);
        await slack.fill(SLACK_ID.toLowerCase());
        await expect(page.getByText('Valid id')).toHaveCount(2);
        await page.getByRole('button', { name: 'Continue' }).click();
        await expect(page).toHaveURL(/\/en\/pending$/);
        expect(await idsOf('qa-pending')).toEqual({
          discordUserId: DISCORD_ID,
          slackUserId: SLACK_ID,
        });
        // and the step is not asked again
        await page.goto('/en/identifiers');
        await expect(page).toHaveURL(/\/en\/pending$/);
      } finally {
        await leaveAsFound();
      }
    });

    test('are asked in a window that cannot be closed, over any page, when a platform is added with the session open', async ({
      as,
    }) => {
      const member = await as('member', { viewport: size.viewport });
      try {
        // before: the platform posts nowhere, nothing is asked
        await member.goto('/en/events');
        await atRest(member);
        await expect(windowOf(member)).toHaveCount(0);
        await expect(member.getByRole('heading', { level: 1 })).toBeVisible();

        await configure(['slack']);

        // the very next page of the member, with the same session
        await member.goto('/en/events');
        const dialog = windowOf(member);
        await expect(dialog).toBeVisible();
        await expect(dialog).toHaveAccessibleName('Your Slack id is missing');
        await expect(member.getByLabel('Your Slack id', { exact: true })).toBeFocused();
        await expect(member.getByLabel('Your Discord id', { exact: true })).toHaveCount(0);
        await expect(member.getByRole('button', { name: 'Sign out' })).toBeVisible();

        // it cannot be closed: Escape, a click outside, going elsewhere
        await member.keyboard.press('Escape');
        await expect(dialog).toBeVisible();
        await member.mouse.click(3, 3);
        await expect(dialog).toBeVisible();
        for (const path of ['/en/dashboard', '/en/profile', '/en/events/new']) {
          await member.goto(path);
          await expect(windowOf(member)).toBeVisible();
        }
        await member.goBack();
        await expect(windowOf(member)).toBeVisible();

        // the focus is trapped: Tab goes round inside it
        for (let presses = 0; presses < 14; presses += 1) {
          await member.keyboard.press('Tab');
          // (the focus passes a guard at the edge of the window for a moment: it is polled, not read once)
          await expect
            .poll(() =>
              member.evaluate(() => !!document.activeElement?.closest('[role="alertdialog"]')),
            )
            .toBe(true);
        }

        // a wrong id, then the right one
        const field = member.getByLabel('Your Slack id', { exact: true });
        await field.fill('@everyone');
        await field.blur();
        await expect(member.getByText(/paste the member ID/)).toBeVisible();
        await member.getByRole('button', { name: 'Save' }).click();
        await expect(windowOf(member)).toBeVisible();
        await field.fill(SLACK_ID);
        await member.getByRole('button', { name: 'Save' }).click();
        await expect(windowOf(member)).toHaveCount(0);
        await atRest(member);
        await expect(member.getByRole('heading', { level: 1 })).toBeVisible();
        expect(await idsOf('qa-member')).toMatchObject({ slackUserId: SLACK_ID });
      } finally {
        await leaveAsFound();
      }
    });
  });
}

test.describe('the ids of the members, for everybody', () => {
  test('are refused when another member already gave them, at the first sign-in, in the window and on the profile, and the owner is told about the old ones', async ({
    as,
  }) => {
    const taken = /already used by another member.*contact an owner/;
    try {
      await configure(['slack']);
      await sql(`UPDATE "User" SET "slackUserId" = $1 WHERE login = 'qa-validator'`, [SLACK_ID]);

      const pending = await as('pending');
      await pending.goto('/en/identifiers');
      const step = pending.getByLabel('Your Slack id', { exact: true });
      await step.fill(SLACK_ID);
      await pending.getByRole('button', { name: 'Continue' }).click();
      await expect(pending.getByText(taken)).toBeVisible();
      await expect(step).toHaveValue(SLACK_ID);
      expect(await idsOf('qa-pending')).toMatchObject({ slackUserId: null });
      await step.fill('U04ABCD0001');
      await expect(pending.getByText(taken)).toHaveCount(0);
      await pending.getByRole('button', { name: 'Continue' }).click();
      await expect(pending).toHaveURL(/\/en\/pending$/);

      const member = await as('member');
      await member.goto('/en/dashboard');
      const field = member.getByLabel('Your Slack id', { exact: true });
      await field.fill(SLACK_ID);
      await member.getByRole('button', { name: 'Save' }).click();
      await expect(windowOf(member).getByText(taken)).toBeVisible();
      await field.fill('U04ABCD0002');
      await member.getByRole('button', { name: 'Save' }).click();
      await expect(windowOf(member)).toHaveCount(0);
      await member.goto('/en/profile');
      await atRest(member);
      await member.getByLabel('Your Slack id', { exact: true }).fill(SLACK_ID);
      await member.getByRole('button', { name: 'Save', exact: true }).click();
      await expect(member.getByText(taken)).toBeVisible();
      expect(await idsOf('qa-member')).toMatchObject({ slackUserId: 'U04ABCD0002' });

      // the same id twice, from before it was refused: nobody is locked out, the owner is told who
      await sql(`UPDATE "User" SET "slackUserId" = $1 WHERE login = 'qa-member'`, [SLACK_ID]);
      await member.goto('/en/events');
      await atRest(member);
      await expect(windowOf(member)).toHaveCount(0);
      const owner = await as('owner');
      await owner.goto('/en/settings');
      const notice = owner.getByRole('status').filter({ hasText: 'Some members gave the same id' });
      await expect(notice).toContainText('qa-member');
      await expect(notice).toContainText('qa-validator');
    } finally {
      await leaveAsFound();
    }
  });

  test('are asked of the owner who has just added the platform, who keeps the settings and nothing else, and can remove the channel', async ({
    as,
  }) => {
    const owner = await as('owner');
    try {
      await configure(['discord']);
      await owner.goto('/en/notifications');
      const notice = owner.locator('[data-owner-ids-notice]');
      // the channels stay open to the owner, with a notice that cannot be dismissed and a way to give the id
      await expect(notice).toBeVisible();
      await expect(notice).toContainText('Your Discord id is missing');
      await expect(notice.getByRole('link', { name: 'Give my id' })).toBeVisible();
      await expect(windowOf(owner)).toHaveCount(0);

      // everywhere else the owner is asked, like anybody else, and the server draws no page
      await owner.goto('/en/dashboard');
      const dialog = windowOf(owner);
      await expect(dialog).toBeVisible();
      await expect(dialog).toHaveAccessibleName('Your Discord id is missing');
      await expect(dialog.getByRole('link', { name: 'Open the notifications' })).toBeVisible();
      for (const path of [
        '/en/members',
        '/en/roles',
        '/en/audit-log',
        '/en/events',
        '/en/profile',
      ]) {
        await owner.goto(path);
        await expect(windowOf(owner)).toBeVisible();
        const html = await (await owner.request.get(path)).text();
        expect(html).toContain('data-mention-ids-gate');
      }
      // what is not a page and not the settings is refused too
      expect((await owner.request.get('/api/updates')).status()).toBe(404);

      // from the window the owner goes to the channels, removes the channel, and the obligation is gone at once
      await owner.goto('/en/dashboard');
      await windowOf(owner).getByRole('link', { name: 'Open the notifications' }).click();
      await expect(owner.getByRole('heading', { name: '1. Where to send' })).toBeVisible();
      await expect(owner.getByRole('heading', { name: "2. The BDE's style" })).toHaveCount(0);
      await atRest(owner);
      await tile(owner, 'Discord').click();
      await owner.getByRole('button', { name: 'Remove this channel' }).click();
      await owner
        .getByRole('dialog', { name: 'Remove Discord?' })
        .getByRole('button', { name: 'Remove this channel' })
        .click();
      await expect(notice).toHaveCount(0);
      await owner.goto('/en/dashboard');
      await atRest(owner);
      await expect(windowOf(owner)).toHaveCount(0);
      await expect(owner.getByRole('heading', { level: 1 })).toBeVisible();
    } finally {
      await leaveAsFound();
    }
  });

  test('cannot be got round by taking the window out of the browser: the server sends nothing else, and refuses the rest', async ({
    as,
  }) => {
    const member = await as('member');
    try {
      // what the member could read before
      await member.goto('/en/events?view=list');
      await atRest(member);
      // An event that is not the member's own: their copy of their data rightly names theirs, and which event comes first in the
      // list changes with the day (the first of 2027-01-01 had the title of one of theirs).
      const own = await (await member.request.get('/api/me/export')).text();
      const titles = await member.locator('a[data-row-link]').allInnerTexts();
      const title = titles.map((text) => text.trim()).find((text) => !own.includes(text)) ?? '';
      expect(title.length, `none of ${titles.join(', ')}`).toBeGreaterThan(2);

      await configure(['discord']);

      for (const path of ['/en/events?view=list', '/en/dashboard', '/en/members', '/en/profile']) {
        await member.goto(path);
        await expect(windowOf(member)).toBeVisible();
        // the window is taken out, and so is its veil
        await member.evaluate(() => {
          document
            .querySelectorAll('[role="alertdialog"], [data-slot="dialog-overlay"]')
            .forEach((node) => node.remove());
        });
        // there is nothing left to use: no menu, no page, none of what the member read before
        await expect(member.getByRole('navigation')).toHaveCount(0);
        await expect(member.getByText(title)).toHaveCount(0);
        expect(await member.locator('body').innerText()).not.toContain(title);

        // the server itself sends nothing of the page, whoever asks, with the member's own cookie
        const html = await (await member.request.get(path)).text();
        expect(html).not.toContain(title);
        // what the server sends instead: the gate, with no page in it
        expect(html).toContain('data-mention-ids-gate');
      }
      // what is not a page is refused too: the calendar download of an event, and the feeds that need the member's session
      expect((await member.request.get('/api/events/qa-evt-0001/ics')).status()).toBe(404);
      // The one thing that stays open is the copy of one's own data (the right of access does not wait for more data to be given): it holds the
      // account's own rows only, filtered on the account's id as for anybody, and none of the events read above.
      const copy = await member.request.get('/api/me/export');
      expect(copy.status()).toBe(200);
      expect(await copy.text()).not.toContain(title);
    } finally {
      await leaveAsFound();
    }
  });
});
