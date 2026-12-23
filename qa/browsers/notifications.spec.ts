import type { Page } from '@playwright/test';
import { forgetWords, linkChannels, removeChannels, sql, tile } from './channels';
import { expect, test } from './fixtures';
import { giveOwnerIds, takeIdsBack } from './owner-ids';
import { atRest } from './rest';

/**
 * The page of the notifications, in every engine: who may open it, the first setup in one click, the style and the boxes saved by one bar and
 * found again after a reload, a page that is not left without a question, a channel that is not linked while its test fails, and its
 * removal. Nothing is sent: the addresses are made up, and each journey leaves the platform with no channel and no style.
 */

async function open(page: Page) {
  await page.goto('/en/notifications');
  await expect(page.getByRole('heading', { name: 'Notifications', level: 1 })).toBeVisible();
  await atRest(page);
}

const row = (page: Page, type: string) => page.locator(`[data-notification="${type}"]`);
const chip = (page: Page, type: string, channel: string) =>
  row(page, type).getByRole('button', { name: channel, exact: true });
const bar = (page: Page) => page.getByRole('region', { name: 'Unsaved changes' });

async function save(page: Page) {
  await bar(page).getByRole('button', { name: 'Save' }).click();
  await expect(bar(page)).toHaveCount(0);
}

const sideways = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

test.describe('who may open the page', () => {
  test('the Admin role sees every notification, and that a channel is linked by an owner', async ({
    as,
  }) => {
    const page = await as('admin');
    await open(page);
    for (const name of ['Event confirmed', 'Proposal refused', 'Member removed']) {
      await expect(page.getByRole('button', { name: `Edit: ${name}` })).toBeVisible();
    }
    await expect(page.getByText('Only owners can link or remove a channel.')).toBeVisible();
    await expect(page.getByRole('button', { name: /Discord.*Link/ })).toHaveCount(0);
  });

  test('a member who does not hold the right is sent back to the dashboard, with no menu entry', async ({
    as,
  }) => {
    const page = await as('custom');
    await page.goto('/en/notifications');
    await expect(page).toHaveURL(/\/en\/dashboard/);
    await expect(page.getByRole('link', { name: 'Messages' })).toHaveCount(0);
  });
});

test.describe('the page of the notifications', () => {
  test.beforeEach(async () => {
    await giveOwnerIds();
    // the dataset has a style: each journey starts from a BDE that chose nothing
    await forgetWords('eventProposed');
  });
  test.afterEach(async () => {
    await removeChannels();
    await forgetWords('eventProposed');
    await takeIdsBack();
  });

  test('offers nothing to send while no channel is linked', async ({ as }) => {
    const page = await as('owner');
    await open(page);
    await expect(page.getByText(/Link a channel above first/)).toBeVisible();
    await expect(page.getByRole('button', { name: 'Use the recommended setup' })).toBeDisabled();
    await expect(page.getByRole('button', { name: /^Test:/ }).first()).toBeDisabled();
    await expect(page.locator('[data-notification] [aria-pressed]')).toHaveCount(0);
  });

  test('sets everything up in one click once a channel is linked, and keeps it', async ({ as }) => {
    await linkChannels(['discord']);
    const page = await as('owner');
    await open(page);
    await page.getByRole('button', { name: 'Use the recommended setup' }).click();
    await expect(chip(page, 'eventReminder', 'Discord')).toHaveAttribute('aria-pressed', 'true');
    await expect(row(page, 'eventReminder')).toContainText('Mentions the members in charge');
    await save(page);

    await open(page);
    await expect(chip(page, 'eventConfirmed', 'Discord')).toHaveAttribute('aria-pressed', 'true');
    await expect(row(page, 'eventReminder')).toContainText('Mentions the members in charge');
    // the answers to a proposal are personal: an e-mail, never a chat channel
    await expect(row(page, 'eventApproved').getByRole('button', { name: 'Discord' })).toHaveCount(
      0,
    );
    expect(await page.content()).not.toContain('qa-browsers-secret');
  });

  test('draws the style as it is chosen, saves it with the boxes, and finds both again', async ({
    as,
  }) => {
    await linkChannels(['discord', 'slack']);
    const page = await as('owner');
    await open(page);
    await page.getByText('Sober', { exact: true }).click();
    // the picture is the real message, drawn by the server: a sober one leaves the description out
    await expect(page.getByTestId('preview-discord')).not.toContainText('DJ set');
    await page.getByRole('textbox', { name: 'Signature' }).fill('The BDE team');
    await expect(page.getByTestId('preview-discord')).toContainText('The BDE team');
    await chip(page, 'eventProposed', 'Slack').click();
    await expect(bar(page)).toContainText('3 unsaved changes');
    await save(page);

    await open(page);
    await expect(page.getByRole('radio', { name: /^Sober/ })).toBeChecked();
    await expect(page.getByRole('textbox', { name: 'Signature' })).toHaveValue('The BDE team');
    await expect(chip(page, 'eventProposed', 'Slack')).toHaveAttribute('aria-pressed', 'true');
    await expect(chip(page, 'eventProposed', 'Discord')).toHaveAttribute('aria-pressed', 'false');
    // a notification that says nothing of its own follows the style
    await page.goto('/en/notifications?type=eventProposed');
    // it goes to Slack only: that is the picture the page opens with
    await expect(page.getByTestId('preview-slack')).toContainText('The BDE team');
  });

  test('is not left with changes without a question', async ({ as }) => {
    const page = await as('owner');
    await open(page);
    await page.getByText('Fun', { exact: true }).click();
    const link = page.getByRole('button', { name: 'Edit: Event proposed' });
    await link.click();
    const dialog = page.getByRole('dialog', { name: 'Leave without saving?' });
    await expect(dialog).toContainText('1 change will be lost.');
    await dialog.getByRole('button', { name: 'Cancel' }).click();
    await expect(dialog).toHaveCount(0);
    await expect(page.getByRole('radio', { name: /^Fun/ })).toBeChecked();

    await link.click();
    await dialog.getByRole('button', { name: 'Leave the page' }).click();
    await expect(page).toHaveURL(/type=eventProposed/);
    await open(page);
    await expect(page.getByRole('radio', { name: /^Fun/ })).not.toBeChecked();
  });

  test('does not link a channel whose test fails, and says why under the field', async ({ as }) => {
    const page = await as('owner');
    await open(page);
    await tile(page, 'Discord').click();
    const dialog = page.getByRole('dialog', { name: 'Link Discord' });
    await dialog
      .getByRole('textbox', { name: 'Discord webhook address' })
      .fill('https://evil.example/x');
    await dialog.getByRole('button', { name: 'Test and link' }).click();
    await expect(dialog.getByRole('alert').first()).toBeVisible();
    await expect(dialog.getByRole('textbox', { name: 'Discord webhook address' })).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    await expect(tile(page, 'Discord')).toBeFocused();
    await open(page);
    await expect(tile(page, 'Discord').filter({ hasText: 'Not linked yet' })).toBeVisible();
  });

  test('removes a channel after a question, with what was sent there', async ({ as }) => {
    await linkChannels(['discord', 'slack'], { eventReminder: ['discord', 'slack'] });
    const page = await as('owner');
    await open(page);
    await tile(page, 'Discord').click();
    await page.getByRole('button', { name: 'Remove this channel' }).click();
    const question = page.getByRole('dialog', { name: 'Remove Discord?' });
    await question.getByRole('button', { name: 'Remove this channel' }).click();
    await expect(page.getByText(/^Discord is removed/)).toBeVisible();
    await expect(chip(page, 'eventReminder', 'Discord')).toHaveCount(0);

    await open(page);
    await expect(tile(page, 'Discord').filter({ hasText: 'Not linked yet' })).toBeVisible();
    await expect(chip(page, 'eventReminder', 'Slack')).toHaveAttribute('aria-pressed', 'true');
    const [settings] = await sql(
      `SELECT config->'notifications'->'eventReminder' AS sent FROM "PlatformSettings"`,
    );
    expect(settings?.sent).toEqual(['slack']);
  });
});

for (const [screen, viewport] of Object.entries({
  phone: { width: 390, height: 844 },
  tablet: { width: 768, height: 1024 },
  computer: { width: 1280, height: 800 },
})) {
  for (const colorScheme of ['light', 'dark'] as const) {
    test(`every notification is whole on a ${screen}, ${colorScheme}`, async ({ as }) => {
      await giveOwnerIds();
      await linkChannels(['discord', 'slack']);
      try {
        const page = await as('owner', { viewport, colorScheme });
        await open(page);
        expect(await sideways(page), 'the page scrolls sideways').toBeLessThanOrEqual(0);
        const rows = page.locator('[data-notification]');
        expect(await rows.count()).toBeGreaterThan(5);
        const facts = await rows.evaluateAll((all) =>
          all.flatMap((one) => {
            const frame = one.getBoundingClientRect();
            return [...one.querySelectorAll('a, button')].map((control) => {
              const box = control.getBoundingClientRect();
              return {
                name: control.textContent,
                outside: box.left < frame.left - 1 || box.right > frame.right + 1,
                cut: control.scrollWidth > control.clientWidth + 1,
                height: box.height,
              };
            });
          }),
        );
        expect(facts.filter((fact) => fact.outside || fact.cut)).toEqual([]);
        if (screen === 'phone') {
          expect(
            facts.filter((fact) => fact.height < 44),
            'too small for a finger',
          ).toEqual([]);
        }
      } finally {
        await removeChannels();
        await takeIdsBack();
      }
    });
  }
}
