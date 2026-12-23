import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';
import { atRest } from './rest';

/** The settings page: one bar says what is not saved, saves it, gives it back, and does not let it be lost by a link. */

const bar = (page: Page) => page.getByRole('region', { name: 'Unsaved changes' });
const name = (page: Page) => page.getByRole('textbox', { name: 'Name of the BDE' });
const contact = (page: Page) => page.getByRole('textbox', { name: /^Contact address/ });
const updates = (page: Page) => page.getByRole('switch', { name: 'Tell me about new versions' });

async function open(page: Page) {
  await page.goto('/en/settings');
  await expect(name(page)).toBeVisible();
  await atRest(page);
}

for (const [size, viewport] of [
  ['a computer', { width: 1280, height: 800 }],
  ['a phone', { width: 390, height: 844 }],
] as const) {
  test.describe(`the bar of the settings, on ${size}`, () => {
    test('counts what changed in several sections, gives it back, and saves it at once', async ({
      as,
    }) => {
      const page = await as('owner', { viewport });
      await open(page);
      await expect(bar(page)).toHaveCount(0);
      const before = await contact(page).inputValue();
      const told = await updates(page).isChecked();

      await contact(page).fill('bureau@example.org');
      await updates(page).click();
      await expect(bar(page)).toContainText('2 unsaved changes');
      await expect(bar(page)).toBeInViewport({ ratio: 1 });
      await expect(page.getByText('Not saved', { exact: true })).toHaveCount(2);

      await bar(page).getByRole('button', { name: 'Cancel' }).click();
      await expect(contact(page)).toHaveValue(before);
      await expect(updates(page)).toBeChecked({ checked: told });
      await expect(bar(page)).toHaveCount(0);

      await contact(page).fill('bureau@example.org');
      await updates(page).click();
      try {
        await bar(page).getByRole('button', { name: 'Save' }).click();
        await expect(page.getByText('Saved', { exact: true })).toBeVisible();
        await expect(bar(page)).toHaveCount(0);
        await open(page);
        await expect(contact(page)).toHaveValue('bureau@example.org');
        await expect(updates(page)).toBeChecked({ checked: !told });
      } finally {
        await open(page);
        await contact(page).fill(before);
        if ((await updates(page).isChecked()) !== told) await updates(page).click();
        const save = bar(page).getByRole('button', { name: 'Save' });
        if ((await save.count()) > 0) await save.click();
        await expect(bar(page)).toHaveCount(0);
        await atRest(page);
      }
    });

    test('takes the person to what is refused, and asks before a link loses what was typed', async ({
      as,
    }) => {
      const page = await as('owner', { viewport });
      await open(page);
      const before = await name(page).inputValue();
      await name(page).fill('');
      await bar(page).getByRole('button', { name: 'Save' }).click();
      await expect(name(page)).toBeFocused();
      await expect(name(page)).toHaveAttribute('aria-invalid', 'true');
      await expect(bar(page)).toBeVisible();

      const link = page.getByRole('main').locator('a', { hasText: 'Open Notifications' });
      await link.click();
      const question = page.getByRole('dialog', { name: 'Leave without saving?' });
      await question.getByRole('button', { name: 'Cancel' }).click();
      await expect(question).toHaveCount(0);
      await expect(name(page)).toHaveValue('');
      await link.click();
      await question.getByRole('button', { name: 'Leave the page' }).click();
      await expect(page).toHaveURL(/\/en\/notifications$/);
      await open(page);
      await expect(name(page)).toHaveValue(before);
    });
  });
}
