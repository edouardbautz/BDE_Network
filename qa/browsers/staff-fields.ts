import type { Page } from '@playwright/test';
import { expect } from './fixtures';

// The staff's form of the QA platform is the usual model, in the language of the BDE (French), whatever the language of the interface: its
// labels are data. The words the platform writes around them (Yes, Prefilled) follow the interface.

export const people = (page: Page) =>
  page.getByRole('spinbutton', { name: /^Nombre max de personnes/ });
export const hours = (page: Page) =>
  page.getByRole('spinbutton', { name: /^Délai de désinscription/ });
export const keywords = (page: Page) => page.getByRole('textbox', { name: /^Mots-clés/ });

/** A choice among pills: the visible label is what a person clicks (the radio under it is hidden). */
export async function choose(page: Page, label: string) {
  await page
    .locator('label')
    .filter({ hasText: new RegExp(`^${label}$`) })
    .click();
  await expect(page.getByRole('radio', { name: label, exact: true })).toBeChecked();
}

/** Everything the usual model asks; the organizer is the author until somebody says otherwise. */
export async function answerStaff(
  page: Page,
  answers: {
    audience: string;
    people: string;
    waitingList: 'Yes' | 'No';
    kind: string;
    hours: string;
    words: string[];
  },
) {
  await choose(page, answers.audience);
  await people(page).fill(answers.people);
  await choose(page, answers.waitingList);
  await page.getByRole('combobox', { name: /^Genre/ }).selectOption(answers.kind);
  await hours(page).fill(answers.hours);
  for (const word of answers.words) {
    await keywords(page).fill(word);
    await keywords(page).press('Enter');
  }
}
