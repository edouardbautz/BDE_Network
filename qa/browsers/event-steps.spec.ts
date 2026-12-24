import { showSteps, showWholeForm } from './event-form';
import { expect, test } from './fixtures';
import { sql } from './channels';
import { atRest } from './rest';

/**
 * The form of a new event in steps: a person who has never written one is asked one thing at a time, nothing typed is lost on the way, a
 * draft can be kept at once, and whoever writes many has everything on one page, the next time too.
 */
const aDayAhead = (days: number) =>
  new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);

const SCREENS = {
  computer: { width: 1280, height: 900 },
  phone: { width: 390, height: 844 },
};

for (const [screen, viewport] of Object.entries(SCREENS)) {
  test.describe(`the form of a new event in steps, on a ${screen}`, () => {
    test('leads a proposer from the title to the proposal, and back without losing anything', async ({
      as,
    }, testInfo) => {
      const title = `PW ${testInfo.project.name} steps ${screen} ${Date.now()}`;
      const page = await as('proposer', { viewport });
      await page.goto(`/en/events/new?date=${aDayAhead(70)}`);
      await showSteps(page);
      const step = page.locator('[aria-current="step"]');
      await expect(step).toHaveText('1. What and when');
      await expect(page.getByRole('combobox', { name: 'Repeat' })).toBeHidden();
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
        'nothing scrolls sideways',
      ).toBe(true);

      // a field missing: said here, with the focus on it
      await page.getByRole('button', { name: 'Continue' }).click();
      await expect(page.getByRole('textbox', { name: 'Title' })).toBeFocused();
      await page.getByRole('textbox', { name: 'Title' }).fill(title);
      await page.getByRole('textbox', { name: 'Location' }).fill('Room');
      await page.getByRole('textbox', { name: 'Description' }).fill('Written in steps.');
      // Enter in a field goes on, like the button
      await page.getByRole('textbox', { name: 'Title' }).press('Enter');
      await expect(step).toHaveText('2. Repeat, people in charge');
      await expect(page.getByRole('heading', { name: /^Step 2 of 2/ })).toBeFocused();
      await expect(page.getByText(title)).toBeVisible();

      await page.getByRole('button', { name: '1. What and when' }).click();
      await expect(page.getByRole('textbox', { name: 'Title' })).toHaveValue(title);
      await page.getByRole('button', { name: 'Continue' }).click();
      await page.getByRole('button', { name: 'Send the proposal' }).click();
      await expect(page.getByRole('heading', { name: title, level: 1 })).toBeVisible();
      await expect(page.getByText('Awaiting validation').first()).toBeVisible();
      await atRest(page);
      await sql(`DELETE FROM "Event" WHERE title = $1`, [title]);
    });

    test('keeps a draft from the first step', async ({ as }, testInfo) => {
      const title = `PW ${testInfo.project.name} early one ${screen} ${Date.now()}`;
      const page = await as('validator', { viewport });
      await page.goto(`/en/events/new?date=${aDayAhead(71)}`);
      await showSteps(page);
      await page.getByRole('textbox', { name: 'Title' }).fill(title);
      await page.getByRole('textbox', { name: 'Location' }).fill('Room');
      await page.getByRole('textbox', { name: 'Description' }).fill('To be continued.');
      await page.getByRole('button', { name: 'Keep as a draft' }).click();
      await expect(page.getByRole('heading', { name: title, level: 1 })).toBeVisible();
      await expect(page.getByText('Draft').first()).toBeVisible();
      await atRest(page);
      await sql(`DELETE FROM "Event" WHERE title = $1`, [title]);
    });
  });
}

test('remembers who wants everything on one page', async ({ as }) => {
  const page = await as('validator');
  await page.goto('/en/events/new');
  await showSteps(page);
  await page.getByRole('textbox', { name: 'Title' }).fill('Typed before');
  await showWholeForm(page);
  // what was typed stays, and every field is there
  await expect(page.getByRole('textbox', { name: 'Title' })).toHaveValue('Typed before');
  await expect(page.getByRole('combobox', { name: 'Repeat' })).toBeVisible();
  await expect(page.getByRole('combobox', { name: 'What to do with this event?' })).toBeVisible();

  await page.goto('/en/events/new');
  await expect(page.getByRole('combobox', { name: 'Repeat' })).toBeVisible();
  await showSteps(page);
  await expect(page.getByRole('combobox', { name: 'Repeat' })).toBeHidden();
});
