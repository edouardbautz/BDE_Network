import { expect, test } from './fixtures';
import { atRest } from './rest';

/**
 * Somebody who discovers the platform with nobody to explain it: each first screen says, in one sentence, what the person can do
 * here, and on a screen of a phone it is read without scrolling.
 */

const HOME = [
  ['member', /This is what the BDE has coming up/],
  ['proposer', /You can propose an event/],
  ['validator', /validate the ones members propose/],
  ['owner', /The whole BDE is here/],
] as const;

test.describe('the first minute', () => {
  for (const [persona, sentence] of HOME) {
    test(`tells a ${persona} what they can do, on the first screen of a phone`, async ({ as }) => {
      const page = await as(persona, { viewport: { width: 360, height: 740 } });
      await page.goto('/en/dashboard');
      await atRest(page);
      await expect(page.getByText(sentence)).toBeInViewport();
    });
  }

  test('takes a member to the link for their own calendar', async ({ as }) => {
    const page = await as('member');
    await page.goto('/en/dashboard');
    await atRest(page);
    await page.getByRole('link', { name: 'your own calendar' }).click();
    await expect(
      page.getByRole('heading', { name: 'See the events in my own calendar' }),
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
