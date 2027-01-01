import { Client } from 'pg';
import { FIXTURES } from '../dataset';
import { expect, test } from './fixtures';
import { atRest } from './rest';

/**
 * Somebody who discovers the platform with nobody to explain it: each first screen says, in one sentence, what the person can do
 * here, and on a screen of a phone it is read without scrolling.
 */

const HOME = [
  ['member', /This is what the BDE has coming up/],
  ['proposer', /You can propose an event/],
  // something waits for the answer of these two in the dataset
  ['validator', /waiting for your answer/],
  ['owner', /waiting for your answer/],
] as const;

async function sql(query: string, params: unknown[] = []) {
  const db = new Client({ connectionString: process.env.QA_DATABASE_URL });
  await db.connect();
  try {
    return (await db.query(query, params)).rows as Record<string, unknown>[];
  } finally {
    await db.end();
  }
}

test.describe('the first minute', () => {
  for (const [persona, sentence] of HOME) {
    test(`tells a ${persona} what they can do, on the first screen of a phone`, async ({ as }) => {
      const page = await as(persona, { viewport: { width: 360, height: 740 } });
      await page.goto('/en/dashboard');
      await atRest(page);
      await expect(page.getByText(sentence)).toBeInViewport();
    });
  }

  test('gives a newcomer their steps first on a phone, ticks the one they do, and lets the list go', async ({
    as,
  }) => {
    const [before] = await sql(
      `SELECT "calendarToken" AS token FROM "User" WHERE login = 'qa-member'`,
    );
    const newcomer = () =>
      sql(
        `UPDATE "User" SET "calendarToken" = NULL, "homeStepsHidden" = false WHERE login = 'qa-member'`,
      );
    try {
      await newcomer();
      const page = await as('member', { viewport: { width: 390, height: 844 } });
      await page.goto('/en/dashboard');
      await atRest(page);
      const steps = page.getByRole('region', { name: 'Getting started' });
      const step = steps.getByRole('link', { name: 'Get the events on my phone' });
      await expect(step).toBeInViewport();
      await step.click();
      await expect(page).toHaveURL(/\/en\/profile#calendar$/);
      // The step is done when the profile has made the link, which the page shows then. The address changes before, and
      // `atRest` waits for nothing after a click: the network of this document was already idle once.
      await expect(page.locator('#calendar-feed-url')).toHaveValue(/\/api\/calendar\/.+\.ics$/);
      await atRest(page);
      await page.goto('/en/dashboard');
      await atRest(page);
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      await expect(steps).toHaveCount(0);

      // or it is hidden, and stays so on another device
      await newcomer();
      await page.reload();
      await atRest(page);
      await steps.getByRole('button', { name: 'Hide' }).click();
      await expect(steps).toHaveCount(0);
      await atRest(page);
      const elsewhere = await as('member');
      await elsewhere.goto('/en/dashboard');
      await atRest(elsewhere);
      await expect(elsewhere.getByRole('heading', { level: 1 })).toBeVisible();
      await expect(elsewhere.getByRole('region', { name: 'Getting started' })).toHaveCount(0);
    } finally {
      await sql(
        `UPDATE "User" SET "calendarToken" = $1, "homeStepsHidden" = false WHERE login = 'qa-member'`,
        [before?.token ?? null],
      );
    }
  });

  test('takes a validator from the home page to the proposals', async ({ as }) => {
    const page = await as('validator', { viewport: { width: 390, height: 844 } });
    await page.goto('/en/dashboard');
    await atRest(page);
    const toDo = page.getByRole('region', { name: 'To do' });
    await toDo.getByRole('link', { name: /proposed events?/ }).click();
    await expect(page).toHaveURL(/\/en\/events\/review$/);
  });

  test('tells a proposer why a proposal was refused, and takes them to correct it', async ({
    as,
  }) => {
    const id = FIXTURES.events.ownProposed;
    const [before] = await sql(`SELECT "authorLogin" AS login FROM "Event" WHERE id = $1`, [id]);
    expect(before?.login).toBe('qa-proposer');
    try {
      await sql(
        `UPDATE "Event" SET status = 'DRAFT', "refusalComment" = 'The room is missing.', "refusedByLogin" = 'qa-validator', "refusedAt" = now() WHERE id = $1`,
        [id],
      );
      const page = await as('proposer', { viewport: { width: 390, height: 844 } });
      await page.goto('/en/dashboard');
      await atRest(page);
      const own = page.getByRole('region', { name: 'My proposals' });
      await expect(own.getByText(/The room is missing\./)).toBeInViewport();
      // (a journey of another file may have left a proposal of its own to correct: this one is found by its address)
      await own.locator(`a[href$="/events/${id}/edit"]`).click();
      await expect(page).toHaveURL(new RegExp(`/en/events/${id}/edit$`));
      await atRest(page);
    } finally {
      await sql(
        `UPDATE "Event" SET status = 'PROPOSED', "refusalComment" = NULL, "refusedByLogin" = NULL, "refusedAt" = NULL WHERE id = $1`,
        [id],
      );
    }
  });

  test('takes a member to the link for their own calendar', async ({ as }) => {
    const page = await as('member');
    await page.goto('/en/dashboard');
    await atRest(page);
    await page.getByRole('link', { name: 'your own calendar' }).click();
    await expect(
      page.getByText('See the events in my own calendar', { exact: true }),
    ).toBeVisible();
  });

  test('tells an account that waits who decides and what comes next, and looks again on demand', async ({
    as,
  }) => {
    const page = await as('pending');
    await page.goto('/en/pending');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Your request has been sent');
    await expect(page.getByText(/has to accept it/)).toBeVisible();
    await expect(page.getByText(/Then you will see the BDE's events here/)).toBeVisible();
    await atRest(page);
    await page.getByRole('link', { name: 'See if it is approved' }).click();
    await expect(page).toHaveURL(/\/en\/pending$/);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Your request has been sent');
  });

  test('tells a visitor what the platform is and what the first sign-in does', async ({ as }) => {
    const page = await as('anonymous');
    await page.goto('/en');
    await expect(page.getByText(/no password to create/)).toBeVisible();
    await expect(page.getByText(/First visit\? Sign in/)).toBeVisible();
  });
});
