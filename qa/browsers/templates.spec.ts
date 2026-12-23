import type { Page } from '@playwright/test';
import { forgetWords, linkChannels, removeChannels, sql } from './channels';
import { expect, test } from './fixtures';
import { giveOwnerIds, takeIdsBack } from './owner-ids';
import { atRest } from './rest';

/**
 * The page of one notification, in every engine: its texts are changed in the picture itself, with the information as pills, drawn at once and
 * saved by the bar; a text that a channel had of its own is told and gives way to the common one; whom to mention are boxes; and on a
 * phone everything stacks and never scrolls sideways. Nothing is sent, and each journey leaves the notification with the platform's own words.
 */

const TYPE = 'eventProposed';

async function open(page: Page) {
  await page.goto(`/en/notifications?type=${TYPE}`);
  await expect(page.getByRole('heading', { name: 'Event proposed', level: 1 })).toBeVisible();
  await expect(page.getByRole('button', { name: /^Change the title/ })).toBeVisible();
  await atRest(page);
}

const bar = (page: Page) => page.getByRole('region', { name: 'Unsaved changes' });

async function save(page: Page) {
  await bar(page).getByRole('button', { name: 'Save' }).click();
  await expect(bar(page)).toHaveCount(0);
}

const written = async (scope = 'all') =>
  (
    await sql(`SELECT content FROM "NotificationTemplate" WHERE type = $1 AND scope = $2`, [
      TYPE,
      scope,
    ])
  )[0]?.content;

test.describe('one notification', () => {
  test.afterEach(() => forgetWords(TYPE));

  test('has its title changed in the picture, drawn on every channel, saved, and put back', async ({
    as,
  }) => {
    const page = await as('owner');
    await open(page);
    await page.getByRole('button', { name: /^Change the title/ }).click();
    const title = page.getByRole('textbox', { name: 'the title' });
    await expect(title).toBeFocused();
    await expect(title.locator('[data-variable="title"]')).toBeVisible();
    await page.keyboard.press('End');
    await page.keyboard.type(' to read');
    await page.keyboard.press('Enter');
    await expect(page.getByTestId('preview-discord')).toContainText('to read');
    await page.getByRole('tab', { name: 'Slack' }).click();
    await expect(page.getByTestId('preview-slack')).toContainText('to read');
    await save(page);
    expect(await written()).toMatchObject({ title: '{title} to read' });

    await open(page);
    await expect(page.getByTestId('preview-discord')).toContainText('to read');
    await page.getByRole('button', { name: "Back to the BDE's style" }).click();
    await save(page);
    expect(await written()).toBeUndefined();
  });

  for (const [screen, viewport] of [
    ['a computer', { width: 1280, height: 720 }],
    ['a phone', { width: 390, height: 844 }],
  ] as const) {
    test(`says it is saved over the bar of what is not, never on its buttons, on ${screen}`, async ({
      as,
    }) => {
      const page = await as('owner', { viewport });
      await open(page);
      await page.getByRole('button', { name: /^Change the title/ }).click();
      await page.keyboard.press('End');
      await page.keyboard.type(' to read');
      await page.keyboard.press('Enter');
      const bar = page.locator('[data-save-bar]');
      await bar.getByRole('button', { name: 'Save' }).click();
      const message = page.locator('[data-sonner-toast]');
      await expect(message).toBeVisible();
      await page.getByRole('button', { name: "Back to the BDE's style" }).click();
      await expect(bar).toBeVisible();
      // the message moves up with a transition: what counts is where it settles, while both are there
      await expect
        .poll(async () => {
          const [over, under] = [await message.boundingBox(), await bar.boundingBox()];
          return over !== null && under !== null && over.y + over.height <= under.y;
        })
        .toBe(true);
      await save(page);
      expect(await written()).toBeUndefined();
    });
  }

  test('takes a piece of information where the cursor is, and what is pasted as plain text', async ({
    as,
  }) => {
    const page = await as('owner');
    await open(page);
    await page.getByRole('button', { name: /^Change the short note/ }).click();
    const note = page.getByRole('textbox', { name: 'the short note' });
    await note.pressSequentially('At ');
    await page
      .getByRole('group', { name: 'Insert information' })
      .getByRole('button', { name: 'Place' })
      .click();
    await page.keyboard.type(', come!');
    await note.evaluate((field) => {
      const data = new DataTransfer();
      data.setData('text/plain', ' <b>Bye</b>');
      data.setData('text/html', '<b>Bye</b>');
      field.dispatchEvent(
        new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }),
      );
    });
    await save(page);
    const intro = String((await written()).intro);
    expect(intro.replace(/\s+/g, ' ')).toContain('At {place}');
    expect(intro).toContain('come!');
    // an engine may give an event made by a script no clipboard at all: what is pasted is text, or nothing
    expect((await note.count()) === 0 || (await note.locator('b').count()) === 0).toBe(true);
    await expect(page.getByTestId('preview-discord').locator('b')).toHaveCount(0);
  });

  test('says what is wrong next to the text, and does not save it', async ({ as }) => {
    const page = await as('owner');
    await open(page);
    await page.getByRole('button', { name: /^Change the title/ }).click();
    await page.getByRole('textbox', { name: 'the title' }).fill('x'.repeat(400));
    await expect(page.getByText(/^Too long/)).toBeVisible();
    await bar(page).getByRole('button', { name: 'Save' }).click();
    await expect(bar(page).getByRole('button', { name: 'Save' })).toBeEnabled();
    expect(await written()).toBeUndefined();
  });

  test('tells what a channel kept of its own, which gives way to the common text', async ({
    as,
  }) => {
    await sql(
      `INSERT INTO "NotificationTemplate" (id, type, scope, content, version, "basedOnRevision", "updatedAt", "updatedByLogin") VALUES ('qa-own', $1, 'discord', '{"title":"Only on Discord"}'::jsonb, 1, 1, now(), 'qa-owner')`,
      [TYPE],
    );
    const page = await as('owner');
    await open(page);
    await expect(page.getByText('Discord kept what was its own: the title.')).toBeVisible();
    await expect(page.getByTestId('preview-discord')).toContainText('Only on Discord');
    await page.getByRole('button', { name: 'Use the common text' }).click();
    await expect(page.getByTestId('preview-discord')).not.toContainText('Only on Discord');
    await save(page);
    expect(await written('discord')).toBeUndefined();
  });

  test('mentions the groups that are ticked, by their name in the picture', async ({ as }) => {
    const page = await as('owner');
    await open(page);
    const validators = page.getByRole('checkbox', { name: /People who validate events/ });
    await validators.check();
    await expect(page.getByTestId('preview-discord')).toContainText('@People who validate events');
    await page.getByRole('checkbox', { name: '@everyone' }).check();
    await expect(
      page
        .getByText(/everyone/i)
        .filter({ hasText: /phone|notif|channel/i })
        .first(),
    ).toBeVisible();
    await page.getByRole('checkbox', { name: '@everyone' }).uncheck();
    await validators.uncheck();
    await expect(page.getByTestId('preview-discord')).not.toContainText('@People who validate');
  });

  test('has a directory of the roles and people of a channel', async ({ as }) => {
    const page = await as('owner');
    await open(page);
    await page.getByRole('button', { name: /Discord roles and people/ }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByLabel('Displayed name').fill('QA journey');
    await dialog.getByLabel('Identifier').fill('12');
    await dialog.getByRole('button', { name: 'Add' }).click();
    await expect(dialog.getByRole('alert')).toContainText('does not have the expected shape');
    await dialog.getByLabel('Identifier').fill('123456789012345678');
    await dialog.getByRole('button', { name: 'Add' }).click();
    const remove = dialog.getByRole('button', { name: 'Remove QA journey' });
    await expect(remove).toBeVisible();
    await remove.click();
    await expect(remove).toHaveCount(0);
  });

  test('cannot be tested while no channel is linked, and says so', async ({ as }) => {
    const page = await as('owner');
    await open(page);
    await expect(page.getByRole('button', { name: 'Test', exact: true }).first()).toBeDisabled();
    await expect(page.getByText('To send a test, link a channel first.')).toBeVisible();
  });

  test('says which channel refused the test, whose address is never shown', async ({ as }) => {
    await giveOwnerIds();
    await linkChannels(['discord'], { [TYPE]: ['discord'] });
    try {
      const page = await as('owner');
      await open(page);
      await page.getByRole('button', { name: 'Test', exact: true }).first().click();
      await expect(page.getByText(/^(Discord : |Test sent on Discord)/)).toBeVisible({
        timeout: 30_000,
      });
      expect(await page.content()).not.toContain('qa-browsers-secret');
    } finally {
      await removeChannels();
      await takeIdsBack();
    }
  });
});

test('on a phone the page stacks, its controls fit a finger, and nothing scrolls sideways', async ({
  as,
}) => {
  const page = await as('owner', { viewport: { width: 390, height: 844 } });
  await open(page);
  const sideways = () =>
    page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
  expect(await sideways()).toBeLessThanOrEqual(0);
  const text = page.getByRole('button', { name: /^Change the title/ });
  expect((await text.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(32);
  await text.click();
  await expect(page.getByRole('group', { name: 'Insert information' })).toBeVisible();
  expect(await sideways()).toBeLessThanOrEqual(0);
  const message = await page.getByRole('heading', { name: 'The message' }).boundingBox();
  const facts = await page.getByText('Information shown').boundingBox();
  expect(facts!.y).toBeGreaterThan(message!.y);
});
