import type { Page } from '@playwright/test';
import { chooseCategory, showWholeForm } from './event-form';
import { expect, test } from './fixtures';
import { atRest } from './rest';
import { answerStaff } from './staff-fields';

/**
 * A staff that asks its own questions, in every engine: an owner starts from pasted questions and reads what is proposed, adds a list of
 * choices and saves; a new event asks them and the page of the event says the answers; a page that was open meanwhile keeps what was typed.
 * The journeys leave the platform with the usual model and nothing published.
 */

const EVENT_PAGE = /\/en\/events\/(?!new)[^/?]+$/;
const aDayAhead = (days: number) =>
  new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);

async function save(page: Page) {
  const bar = page.getByRole('region', { name: 'Unsaved changes' });
  await bar.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('Saved', { exact: true })).toBeVisible();
  await expect(bar).toHaveCount(0);
  await atRest(page);
}

async function setPublication(page: Page, on: boolean) {
  await page.goto('/en/settings?section=events');
  const toggle = page.getByRole('switch', { name: 'Publish events on the 42 intra' });
  await expect(toggle).toBeVisible();
  await atRest(page);
  if ((await toggle.getAttribute('aria-checked')) === String(on)) return;
  await toggle.click();
  await save(page);
}

async function openTemplate(page: Page) {
  await page.goto('/en/settings?section=staff');
  await expect(page.getByRole('heading', { name: "Start from the staff's form" })).toBeVisible();
  await atRest(page);
}

/** Back to the fourteen fields every platform starts with. */
async function usualModel(page: Page) {
  await openTemplate(page);
  await page.getByRole('button', { name: 'Model', exact: true }).click();
  await page.getByRole('button', { name: 'Usual model' }).click();
  const bar = page.getByRole('region', { name: 'Unsaved changes' });
  // nothing to save when it is the form already
  if ((await bar.count()) > 0) await save(page);
}

async function startEvent(page: Page, title: string, day: string) {
  await page.goto(`/en/events/new?date=${day}`);
  await expect(page.getByRole('heading', { name: 'New event', level: 1 })).toBeVisible();
  await showWholeForm(page);
  await page.getByRole('textbox', { name: 'Title' }).fill(title);
  await chooseCategory(page, 'Sport');
  await page.getByRole('textbox', { name: 'Location' }).fill('Gymnase');
  await page.getByRole('textbox', { name: 'Description' }).fill('Jeux');
}

async function deleteEvent(page: Page, path: string) {
  await page.goto(path);
  await atRest(page);
  await page.getByRole('button', { name: 'Delete event' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Yes, delete permanently' }).click();
  await expect(page).toHaveURL(/\/en\/events(\?|$)/);
}

test.describe('the form a BDE writes for its staff', () => {
  test('starts from pasted questions, is completed and saved, and is what the events ask', async ({
    as,
  }, testInfo) => {
    test.slow();
    const title = `PW ${testInfo.project.name} template ${Date.now()}`;
    const owner = await as('owner');
    let path = '';
    try {
      await setPublication(owner, true);
      await usualModel(owner);

      // a page of the form of an event that stays open while the owner changes what is asked
      const author = await as('validator');
      await startEvent(author, title, aDayAhead(70));
      await answerStaff(author, {
        audience: 'Étudiants',
        people: '40',
        waitingList: 'No',
        kind: 'association',
        hours: '12',
        words: ['jeux'],
      });

      await openTemplate(owner);
      await owner
        .getByRole('textbox', { name: 'Its address, or its questions copied' })
        .fill("Nom de l'event *\nNombre max de personnes *\nBudget *\nEn euros\nSubmit");
      await owner.getByRole('button', { name: 'Read the questions' }).click();
      await expect(owner.getByText('3 fields proposed. Nothing is saved yet.')).toBeVisible();
      await expect(owner.getByText('To check', { exact: true })).toHaveCount(1);

      // the question nobody knows is given its type, its choices, and another place
      await expect(owner.getByRole('button', { name: /^Budget/ })).toHaveAttribute(
        'aria-expanded',
        'true',
      );
      await owner.getByRole('combobox', { name: 'Type of answer' }).selectOption('choice');
      const first = owner.getByRole('textbox', { name: 'Choice 1' });
      await first.click();
      await first.fill('Moins de 50');
      await owner.getByRole('button', { name: 'Add a choice' }).click();
      await owner.getByRole('textbox', { name: 'Choice 2' }).fill('Plus de 50');
      await owner.getByRole('button', { name: 'Move Budget up' }).click();
      await save(owner);
      await openTemplate(owner);
      await expect(owner.getByRole('button', { name: /^Budget/ })).toBeVisible();

      // what was typed is kept, the new question is asked, and the person is told why
      await author.getByRole('button', { name: 'Save the draft' }).click();
      await expect(author.getByText(/The staff's form changed while this page/)).toBeVisible();
      await expect(author.getByRole('textbox', { name: 'Title' })).toHaveValue(title);
      await expect(
        author.getByRole('spinbutton', { name: /^Nombre max de personnes/ }),
      ).toHaveValue('40');
      await expect(author.getByRole('combobox', { name: /^Genre/ })).toHaveCount(0);
      await atRest(author);
      await author
        .locator('label')
        .filter({ hasText: /^Plus de 50$/ })
        .click();
      await author.getByRole('button', { name: 'Save the draft' }).click();
      await expect(author).toHaveURL(EVENT_PAGE);
      path = new URL(author.url()).pathname;
      await expect(author.getByText('Plus de 50').first()).toBeVisible();

      // the version that was replaced can be taken back
      await openTemplate(owner);
      await owner.getByRole('button', { name: 'Earlier versions' }).click();
      await owner
        .getByRole('button', { name: /^Take it back/ })
        .first()
        .click();
      await expect(owner.getByText('14 fields proposed. Nothing is saved yet.')).toBeVisible();
      await save(owner);
    } finally {
      if (path) await deleteEvent(owner, path);
      await usualModel(owner);
      await setPublication(owner, false);
    }
  });

  test('is changed on a phone without scrolling sideways', async ({ as }) => {
    const owner = await as('owner', { viewport: { width: 360, height: 780 } });
    const scrolls = () =>
      owner.evaluate(
        () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
      );
    try {
      await setPublication(owner, true);
      await openTemplate(owner);
      await owner.getByRole('button', { name: /^Genre/ }).click();
      await expect(owner.getByRole('textbox', { name: 'Choice 1', exact: true })).toBeVisible();
      await atRest(owner);
      expect(await scrolls()).toBe(false);
      const source = owner.getByRole('textbox', { name: 'Its address, or its questions copied' });
      await source.fill('https://airtable.com/appABCDEFGHIJKLMN');
      await expect(owner.getByLabel('Airtable token (optional)')).toBeVisible();
      expect(await scrolls(), 'an Airtable').toBe(false);
      for (const way of ['Model', 'File', 'Earlier versions']) {
        await owner.getByRole('button', { name: way, exact: true }).click();
        await atRest(owner);
        expect(await scrolls(), way).toBe(false);
      }
    } finally {
      await setPublication(owner, false);
    }
  });
});
