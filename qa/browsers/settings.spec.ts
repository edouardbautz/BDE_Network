import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';
import { atRest } from './rest';

/** The settings page: one bar says what is not saved, saves it, gives it back, and does not let it be lost by a link. */

const bar = (page: Page) => page.getByRole('region', { name: 'Unsaved changes' });
const name = (page: Page) => page.getByRole('textbox', { name: 'Name of the BDE' });
const contact = (page: Page) => page.getByRole('textbox', { name: /^Contact address/ });
const updates = (page: Page) => page.getByRole('switch', { name: 'Tell me about new versions' });

const language = (page: Page) => page.getByRole('combobox', { name: /^Language of the messages/ });

async function open(page: Page) {
  await page.goto('/en/settings?section=identity');
  await expect(name(page)).toBeVisible();
  await atRest(page);
}

/** How far from its place the next message is drawn while it comes, in pixels: 0 when it fades where it is. */
const slideOfMessages = (page: Page) =>
  page.evaluate(async () => {
    const shown = () => document.querySelector('[data-sonner-toast]');
    const until = performance.now() + 10_000;
    while (!shown() && performance.now() < until) await new Promise(requestAnimationFrame);
    if (!shown()) return Infinity;
    let far = 0;
    const settled = performance.now() + 500;
    while (performance.now() < settled && shown()) {
      far = Math.max(far, Math.abs(new DOMMatrix(getComputedStyle(shown()!).transform).f));
      await new Promise(requestAnimationFrame);
    }
    return far;
  });

/**
 * With a message just come, the bar opened again at the end of the page (where it is higher) and then at the top: at every frame of a second the
 * message is there and leaves the bar alone. What it did before: slide in front of Save, and stay on it at the end of the page.
 */
async function neverCovered(page: Page) {
  await contact(page).fill('other@example.org');
  await expect(bar(page)).toHaveCount(1);
  for (const end of [true, false]) {
    const seen = await page.evaluate(async (atEnd) => {
      window.scrollTo(0, atEnd ? document.documentElement.scrollHeight : 0);
      // what is on the screen: read once a frame is drawn, not before (the bar measures itself while the frame is being made)
      const drawn = () =>
        new Promise((resolve) => requestAnimationFrame(() => setTimeout(resolve)));
      await drawn();
      await drawn();
      let frames = 0;
      const covered: string[] = [];
      const until = performance.now() + 500;
      while (performance.now() < until) {
        const box = document.querySelector('[data-save-bar]')!.getBoundingClientRect();
        for (const one of document.querySelectorAll('[data-sonner-toast]')) {
          const message = one.getBoundingClientRect();
          frames += 1;
          if (message.bottom > box.top + 1 && message.top < box.bottom - 1) {
            covered.push(`${frames}: ${message.top}-${message.bottom} on ${box.top}-${box.bottom}`);
          }
        }
        await drawn();
      }
      return { frames, covered };
    }, end);
    expect(seen.frames).toBeGreaterThan(0);
    expect(seen.covered).toEqual([]);
  }
  await contact(page).fill('bureau@example.org');
  await expect(bar(page)).toHaveCount(0);
}

for (const [size, viewport] of [
  ['a computer', { width: 1280, height: 800 }],
  ['a phone', { width: 390, height: 844 }],
] as const) {
  test.describe(`the bar of the settings, on ${size}`, () => {
    test('counts what changed, gives it back, and saves it at once', async ({ as }) => {
      const page = await as('owner', { viewport });
      await open(page);
      await expect(bar(page)).toHaveCount(0);
      const before = await contact(page).inputValue();
      const spoken = await language(page).inputValue();
      const other = spoken === 'fr' ? 'en' : 'fr';

      await contact(page).fill('bureau@example.org');
      await language(page).selectOption(other);
      await expect(bar(page)).toContainText('2 unsaved changes');
      await expect(bar(page)).toBeInViewport({ ratio: 1 });
      await expect(page.getByText('Not saved', { exact: true })).toHaveCount(1);

      await bar(page).getByRole('button', { name: 'Cancel' }).click();
      await expect(contact(page)).toHaveValue(before);
      await expect(language(page)).toHaveValue(spoken);
      await expect(bar(page)).toHaveCount(0);

      await contact(page).fill('bureau@example.org');
      await language(page).selectOption(other);
      try {
        const slid = slideOfMessages(page);
        await bar(page).getByRole('button', { name: 'Save' }).click();
        await expect(page.getByText('Saved', { exact: true })).toBeVisible();
        expect(await slid).toBeLessThan(1);
        await expect(bar(page)).toHaveCount(0);
        await neverCovered(page);
        await open(page);
        await expect(contact(page)).toHaveValue('bureau@example.org');
        await expect(language(page)).toHaveValue(other);
      } finally {
        await open(page);
        await contact(page).fill(before);
        await language(page).selectOption(spoken);
        const save = bar(page).getByRole('button', { name: 'Save' });
        if ((await save.count()) > 0) await save.click();
        await expect(bar(page)).toHaveCount(0);
        await atRest(page);
      }
    });

    test('counts two parts of the same page, and gives both back', async ({ as }) => {
      const page = await as('owner', { viewport });
      await page.goto('/en/settings?section=features');
      const events = page.getByRole('switch').first();
      await expect(updates(page)).toBeVisible();
      await atRest(page);
      const told = await updates(page).isChecked();
      await events.click();
      await updates(page).click();
      await expect(bar(page)).toContainText('2 unsaved changes');
      await expect(page.getByText('Not saved', { exact: true })).toHaveCount(2);
      await bar(page).getByRole('button', { name: 'Cancel' }).click();
      await expect(events).toBeChecked();
      await expect(updates(page)).toBeChecked({ checked: told });
      await expect(bar(page)).toHaveCount(0);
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

      // the way back to the list: the same address without its question mark, which the browser loads again
      const link = page.getByRole('main').getByRole('link', { name: 'Settings', exact: true });
      await link.click();
      const question = page.getByRole('dialog', { name: 'Leave without saving?' });
      await question.getByRole('button', { name: 'Cancel' }).click();
      await expect(question).toHaveCount(0);
      await expect(name(page)).toHaveValue('');
      await link.click();
      await question.getByRole('button', { name: 'Leave the page' }).click();
      await expect(page).toHaveURL(/\/en\/settings$/);
      await open(page);
      await expect(name(page)).toHaveValue(before);
    });
  });
}
