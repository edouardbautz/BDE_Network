import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';
import { atRest } from './rest';

/**
 * A field is seen before it is used: a text field has a ground of its own, or a hairline when it is read only. The fields of a mail
 * server had the ground of the window they were in (they were made for the grey panel of the installer), so the window that links the
 * e-mail showed labels with nothing under them.
 */
async function fieldsNobodySees(page: Page, within: string): Promise<string[]> {
  return page.locator(within).evaluateAll((roots) => {
    const groundOf = (from: Element | null): string => {
      for (let at = from; at; at = at.parentElement) {
        const { backgroundColor } = getComputedStyle(at);
        if (!/^(transparent|rgba\(.*, 0\))$/.test(backgroundColor)) return backgroundColor;
      }
      return 'none';
    };
    const kinds =
      'input:not([type=checkbox], [type=radio], [type=file], [type=color], [type=hidden], .sr-only), textarea, select';
    return roots
      .flatMap((root) => [...root.querySelectorAll<HTMLElement>(kinds)])
      .filter((field) => field.checkVisibility() && field !== document.activeElement)
      .filter((field) => {
        const { boxShadow, borderTopWidth } = getComputedStyle(field);
        const outlined = boxShadow !== 'none' || borderTopWidth !== '0px';
        return !outlined && groundOf(field) === groundOf(field.parentElement);
      })
      .map((field) => field.id || field.outerHTML.slice(0, 80));
  });
}

for (const colorScheme of ['light', 'dark'] as const) {
  for (const channel of ['Discord', 'E-mail', 'Slack']) {
    test(`the window that links ${channel} shows its fields (${colorScheme})`, async ({ as }) => {
      const page = await as('owner', { colorScheme });
      await page.goto('/en/notifications');
      await atRest(page);
      await page.getByRole('button', { name: new RegExp(`${channel}.*Link`) }).click();
      const dialog = page.getByRole('dialog');
      await expect(dialog.getByRole('textbox').first()).toBeVisible();
      // the focus and the pointer draw a field another way: it is the look at rest that is judged
      await page.mouse.move(0, 0);
      await dialog.getByRole('button', { name: 'Cancel' }).focus();
      // a colour on its way to another is neither of the two
      await page.evaluate(() => Promise.all(document.getAnimations().map((one) => one.finished)));
      expect(await fieldsNobodySees(page, '[role=dialog]')).toEqual([]);
    });
  }
}

for (const path of [
  '/en/events/new',
  '/en/roles/new',
  '/en/members',
  '/en/notifications',
  '/en/settings?section=identity',
  '/en/settings?section=connection',
  '/en/settings?section=owners',
  '/en/settings?section=campuses',
  '/en/settings?section=events',
]) {
  test(`every field of ${path} is seen`, async ({ as }) => {
    const page = await as('owner');
    await page.goto(path);
    await atRest(page);
    expect(await fieldsNobodySees(page, 'main')).toEqual([]);
  });
}
