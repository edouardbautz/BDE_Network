import { expect, type Page } from '@playwright/test';
import { atRest } from './rest';

/**
 * The form of a new event is in steps until the person asks for everything on one page, and the platform keeps that choice: a journey that
 * is not about the steps says which of the two it wants, whatever the one before it left.
 */
async function want(page: Page, wanted: string, other: string) {
  await atRest(page);
  const change = page.getByRole('button', { name: wanted });
  const done = page.getByRole('button', { name: other });
  await expect(change.or(done)).toBeVisible();
  if (await change.isVisible()) {
    // the page changes at once and the choice is kept behind it: a journey that leaves before the answer would cut it short
    const kept = page.waitForResponse(
      (response) =>
        response.request().method() === 'POST' && response.url().includes('/events/new'),
    );
    await change.click();
    await kept;
  }
  await expect(done).toBeVisible();
  await atRest(page);
}

export const showWholeForm = (page: Page) => want(page, 'Show everything', 'Step by step');
export const showSteps = (page: Page) => want(page, 'Step by step', 'Show everything');

/** A category, by its pill (the radio button under it is out of sight). */
export async function chooseCategory(page: Page, label: string) {
  await page.locator('label').filter({ hasText: label }).first().click();
  await expect(page.getByRole('radio', { name: label, exact: true })).toBeChecked();
}
