import type { Page } from '@playwright/test';
import en from '../../messages/en.json';
import fr from '../../messages/fr.json';
import { TRACKS, type TrackId, type TutorialStep } from '../../src/lib/tutorial/tracks';
import type { PersonaKey } from '../personas';
import { sql } from './channels';
import { expect, test } from './fixtures';
import { setIntraPublication } from './intra-setting';

/**
 * The interactive tutorial, each track from the invitation to the last screen, by the real elements of the platform, on a computer and on a phone.
 * And what it promises: the browser asks the server for nothing but where the person stands, and the database holds the same rows after it.
 */
const WHO: Record<TrackId, PersonaKey> = {
  owner: 'owner',
  validator: 'validator',
  proposer: 'proposer',
  staff: 'staff',
  member: 'member',
};
const loginOf = (track: TrackId) => `qa-${WHO[track]}`;

const SCREENS = {
  computer: { width: 1280, height: 900 },
  phone: { width: 390, height: 844 },
};

const invite = (track: TrackId, state = 'NEW', step = 0) =>
  sql(
    `UPDATE "User" SET "tutorialState" = $2::"TutorialState", "tutorialStep" = $3, "tutorialTrack" = $4 WHERE login = $1`,
    [loginOf(track), state, step, state === 'NEW' ? null : track],
  );
const progressOf = async (track: TrackId) =>
  (
    await sql(
      `SELECT "tutorialState"::text AS state, "tutorialStep" AS step, "tutorialTrack" AS track FROM "User" WHERE login = $1`,
      [loginOf(track)],
    )
  )[0];

/** Every row of the database but where people stand in the tutorial (and the reminders, which the platform claims by itself). */
async function everything(): Promise<Record<string, string>> {
  const tables = await sql(
    `SELECT table_name AS name FROM information_schema.tables WHERE table_schema = 'public' AND table_name <> 'EventReminder' ORDER BY 1`,
  );
  const found: Record<string, string> = {};
  for (const { name } of tables) {
    const [row] = await sql(
      `SELECT md5(coalesce(string_agg(r, '|' ORDER BY r), '')) AS hash FROM (SELECT (to_jsonb(t) - 'tutorialState' - 'tutorialStep' - 'tutorialTrack' - 'updatedAt')::text AS r FROM "${name}" t) s`,
    );
    found[name] = row?.hash;
  }
  return found;
}

const guide = (page: Page, words = en) =>
  page.getByRole('region', { name: words.tutorial.name, exact: true });
const marked = (page: Page, name: string) =>
  page.locator(`[data-tour="${name}"]`).filter({ visible: true }).first();

/** The ring is around the element that is shown, and the card does not lie on it. */
async function isPointedAt(page: Page, names: readonly string[]) {
  const target = page
    .locator(names.map((name) => `[data-tour="${name}"]`).join(','))
    .filter({ visible: true })
    .first();
  await expect(target).toBeVisible();
  await expect
    .poll(async () => {
      const [ring, element, card] = await Promise.all([
        page.locator('[data-tutorial-ring]').boundingBox(),
        target.boundingBox(),
        guide(page).boundingBox(),
      ]);
      if (!ring || !element || !card) return 'not drawn yet';
      const around = Math.abs(ring.x + 5 - element.x) < 4 && Math.abs(ring.y + 5 - element.y) < 4;
      if (!around)
        return `the ring is at ${ring.x},${ring.y} and the element at ${element.x},${element.y}`;
      const over =
        card.x < element.x + element.width &&
        element.x < card.x + card.width &&
        card.y < element.y + element.height &&
        element.y < card.y + card.height;
      return over ? 'the card covers the element' : 'fine';
    })
    .toBe('fine');
  return target;
}

/** Does what the step asks, with the real buttons. */
async function follow(page: Page, step: TutorialStep) {
  await expect(guide(page)).toContainText(
    en.tutorial.steps[step.key as keyof typeof en.tutorial.steps].go,
  );
  // The loading screen has the same tabs as the page: one that is replaced between the press and the release gets no click from the browser.
  await expect(page.locator('[data-slot="skeleton"]')).toHaveCount(0);
  const target = await isPointedAt(page, step.target);
  await target.click();
  if (step.through) await marked(page, step.through).click();
  const dialog = page.getByRole('dialog').or(page.getByRole('alertdialog'));
  if (step.key === 'channel') {
    await dialog.getByRole('button', { name: en.templates.home.tryAndLink }).click();
  } else if (
    typeof step.done === 'object' &&
    'practice' in step.done &&
    step.done.practice !== 'event' &&
    step.done.practice !== 'role'
  ) {
    if (step.done.practice === 'refuse')
      await dialog.getByRole('textbox').fill('Which room is it in?');
    await dialog.locator('[data-slot="dialog-footer"] button').last().click();
  }
}

for (const [screen, viewport] of Object.entries(SCREENS)) {
  test.describe(`the tutorial, on a ${screen}`, () => {
    for (const track of Object.keys(TRACKS) as TrackId[]) {
      test(`teaches the ${track} by doing, and leaves nothing behind`, async ({ as }) => {
        const steps = TRACKS[track];
        if (track === 'staff') await setIntraPublication(true);
        await invite(track);
        const before = await everything();
        const page = await as(WHO[track], { viewport });
        const asked: string[] = [];
        page.on('request', (request) => {
          if (request.method() !== 'GET')
            asked.push(`${request.method()} ${new URL(request.url()).pathname}`);
        });
        try {
          await page.goto('/en/dashboard');
          await expect(guide(page)).toContainText(en.tutorial.welcome);
          await guide(page).getByRole('button', { name: en.tutorial.start }).click();
          for (const [index, step] of steps.entries()) {
            await expect(guide(page)).toContainText(`Step ${index + 1} of ${steps.length}`);
            await follow(page, step);
          }
          await expect(guide(page)).toContainText(en.tutorial.done);
          await expect(guide(page)).toBeFocused();
          // it is over once it is closed, and not before: a page that loads again finds it
          await page.reload();
          await expect(guide(page)).toContainText(en.tutorial.done);
          await guide(page).getByRole('button', { name: en.tutorial.close }).click();
          await expect(guide(page)).toHaveCount(0);
          await expect.poll(() => progressOf(track)).toEqual({ state: 'DONE', step: 0, track });

          expect([...new Set(asked)], 'the browser asked for nothing else').toEqual([
            'POST /api/me/tutorial',
          ]);
          expect(await everything(), 'the database holds the same rows').toEqual(before);
        } finally {
          await invite(track, 'DONE');
          if (track === 'staff') await setIntraPublication(false);
        }
      });
    }

    test('is left, taken up where it was, and played again from the menu of the account', async ({
      as,
    }) => {
      await invite('member');
      const page = await as('member', { viewport });
      try {
        // later: it is not shown again by itself
        await page.goto('/en/dashboard');
        await guide(page).getByRole('button', { name: en.tutorial.later }).click();
        await expect(page.getByText(en.tutorial.kept)).toBeVisible();
        await expect.poll(async () => (await progressOf('member'))?.state).toBe('LATER');
        await page.reload();
        await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
        await expect(guide(page)).toHaveCount(0);

        const reopen = async () => {
          await marked(page, 'account').click();
          await page.getByRole('menuitem', { name: en.tutorial.name }).click();
        };
        await reopen();
        await expect(guide(page)).toContainText('Step 1 of 5');
        await guide(page).getByRole('button', { name: en.tutorial.skip }).click();
        // skipped, and led to the page of the next one
        await expect(page).toHaveURL(/\/en\/events$/);
        await expect(guide(page)).toContainText('Step 2 of 5');

        // somebody who goes elsewhere is not held, and can come back
        await marked(page, 'nav:dashboard').click();
        const back = page.getByRole('link', { name: `${en.tutorial.resume} · 2/5` });
        await expect(back).toBeVisible();
        await back.click();
        await expect(guide(page)).toContainText('Step 2 of 5');

        await guide(page).getByRole('button', { name: en.tutorial.quit }).click();
        await expect
          .poll(() => progressOf('member'))
          .toEqual({ state: 'LATER', step: 1, track: 'member' });
        await reopen();
        await expect(page).toHaveURL(/\/en\/events$/);
        await expect(guide(page)).toContainText('Step 2 of 5');

        await invite('member', 'DONE');
        await page.evaluate(() => sessionStorage.clear());
        await page.goto('/en/dashboard');
        await expect(guide(page)).toHaveCount(0);
        await reopen();
        await expect(guide(page)).toContainText('Step 1 of 5');
      } finally {
        await invite('member', 'DONE');
      }
    });
  });
}

test('a button of the card that is pressed while the page arrives gets its click', async ({
  as,
}) => {
  await invite('member', 'ACTIVE', 1);
  const page = await as('member', { viewport: SCREENS.computer });
  // the calendar is held back: its loading screen has nothing to point at, and the card waits in the corner
  let arrive = () => {};
  const held = new Promise<void>((resolve) => (arrive = resolve));
  try {
    await page.goto('/en/dashboard');
    const back = page.getByRole('link', { name: `${en.tutorial.resume} · 2/5` });
    await expect(back).toBeVisible();
    await page.route(/\/en\/events\?.*_rsc=/, async (route) => {
      if (!route.request().headers()['next-router-prefetch']) await held;
      await route.continue();
    });
    await back.click();
    const quit = guide(page).getByRole('button', { name: en.tutorial.quit });
    await expect(quit).toBeVisible();
    await expect(marked(page, 'view')).toHaveCount(0);
    const at = (await quit.boundingBox())!;
    await page.mouse.move(at.x + at.width / 2, at.y + at.height / 2);
    await page.mouse.down();
    arrive();
    await expect(marked(page, 'view')).toBeVisible();
    // the guide looks for its element eight times a second
    await page.waitForTimeout(500);
    await page.mouse.up();
    await expect(guide(page)).toHaveCount(0);
    await expect
      .poll(() => progressOf('member'))
      .toEqual({ state: 'LATER', step: 1, track: 'member' });
  } finally {
    arrive();
    await invite('member', 'DONE');
  }
});

test('the tutorial is done with the keyboard alone, and says what it shows', async ({ as }) => {
  await invite('member');
  const page = await as('member');
  try {
    await page.goto('/fr/dashboard');
    const card = guide(page, fr);
    await card.getByRole('button', { name: fr.tutorial.start }).focus();
    await page.keyboard.press('Enter');
    // the button that was pressed is gone: the focus is on the card
    await expect(card).toBeFocused();
    await expect(card.locator('[aria-live="polite"]')).toContainText(fr.tutorial.steps.events.go);
    await page.keyboard.press('Tab');
    await expect(card.getByRole('button', { name: fr.tutorial.find })).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(marked(page, 'nav:events')).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(card).toContainText(fr.tutorial.steps.view.go);
    // The step is written down after the click: left on its way, it would move the member of the next journey.
    await expect.poll(async () => (await progressOf('member')).step).toBe(1);
  } finally {
    await invite('member', 'DONE');
  }
});

test('the ring does not move by itself for somebody who asked for less motion', async ({ as }) => {
  await invite('member', 'ACTIVE');
  const page = await as('member');
  try {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/en/dashboard');
    const ring = page.locator('[data-tutorial-ring]');
    await expect(ring).toBeVisible();
    expect(await ring.evaluate((element) => getComputedStyle(element).transitionProperty)).toBe(
      'none',
    );
  } finally {
    await invite('member', 'DONE');
  }
});

test('a training page exists for its track only, and says that it is one', async ({ as }) => {
  const page = await as('proposer');
  await page.goto('/en/tutorial/event');
  await expect(page.getByText(en.tutorial.practice)).toBeVisible();
  await page.goto('/en/tutorial/role');
  await expect(page.getByText(en.errorPages.notFound.title, { exact: true })).toBeVisible();
});
