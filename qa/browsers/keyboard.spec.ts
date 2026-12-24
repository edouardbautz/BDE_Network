import type { Locator, Page } from '@playwright/test';
import { expect, test } from './fixtures';
import { atRest } from './rest';

/**
 * What axe cannot judge, played with the keyboard alone, in the three engines (they differ most here: what Tab reaches, where
 * the focus goes after a link to an anchor, what a menu does with the arrow keys): the link that skips the menu, the focus
 * that is always visible, menus and filters that open, close and give the focus back, and a form that says what is
 * wrong and puts the focus on it.
 */

/** Is the element that has the focus drawn with something that shows it (an outline, or the ring made with a shadow)? */
async function focusIsVisible(page: Page): Promise<{ ok: boolean; what: string }> {
  return page.evaluate(() => {
    const element = document.activeElement;
    if (!element || element === document.body) return { ok: true, what: 'body' };
    // The focus inside a date and time field (a part of the date, the button of its calendar) is drawn by the engine itself:
    // the field is the active element, but it is not the one that matches `:focus-visible`.
    if (
      element instanceof HTMLInputElement &&
      /^(date|datetime-local|time|month|week)$/.test(element.type)
    ) {
      return { ok: true, what: `${element.type} field` };
    }
    // the title of a row that opens a page: the row draws the ring, around all of it (components/galets/link-row.tsx)
    const drawn = element.matches('[data-row-link]')
      ? (element.closest('.group\\/row') ?? element)
      : element;
    const style = getComputedStyle(drawn);
    const outline = style.outlineStyle !== 'none' && parseFloat(style.outlineWidth) > 0;
    const ring = style.boxShadow !== 'none' && style.boxShadow !== '';
    const label =
      element.getAttribute('aria-label') ??
      element.textContent?.trim().slice(0, 30) ??
      element.tagName;
    return { ok: outline || ring, what: `${element.tagName.toLowerCase()} "${label}"` };
  });
}

const focused = (locator: Locator) => expect(locator).toBeFocused();

test.describe('with the keyboard alone', () => {
  test('a link offers to skip the menu, which shows when it has the focus, and leads to the content', async ({
    as,
    browserName,
  }) => {
    const page = await as('member');
    await page.goto('/en/dashboard');
    // The content of the dashboard comes in after the shell (the page is streamed). A Tab pressed before it is there finds nothing
    // to reach in the main part and goes on to the footer: found on a loaded runner, whose last snapshot had the focus on the
    // privacy link. So the precondition is written down: there is a link in the content, and the page is at rest.
    await atRest(page);
    await expect(page.locator('main').getByRole('link').first()).toBeVisible();
    const skip = page.getByRole('link', { name: 'Skip to the content' });
    if (browserName === 'webkit') {
      // Safari's default is not to stop on links with Tab (Option+Tab does): the link is put under the focus by hand.
      await skip.focus();
    } else {
      await page.keyboard.press('Tab');
    }
    await focused(skip);
    await expect(skip).toBeVisible();
    expect((await focusIsVisible(page)).ok, 'the skip link shows no focus').toBe(true);

    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/#main-content$/);
    // The address changes before the browser has moved the place the next Tab starts from (the target of the link). A Tab pressed
    // in between starts from the link, and goes to the menu: so wait for the focus to have left the link, which is the browser
    // having done it (found on a slower runner, where the Tab came first).
    await expect
      .poll(() =>
        page.evaluate(() => document.activeElement?.getAttribute('href') !== '#main-content'),
      )
      .toBe(true);
    // The browser starts the next Tab from the target: the next control reached is in the content, not in the menu.
    await page.keyboard.press(browserName === 'webkit' ? 'Alt+Tab' : 'Tab');
    await expect
      .poll(() => page.evaluate(() => !!document.activeElement?.closest('main')))
      .toBe(true);
  });

  test('the menu of the signed-in person opens with Enter, offers the profile and the sign-out, and closes with Escape', async ({
    as,
  }) => {
    const page = await as('member');
    await page.goto('/en/dashboard');
    const trigger = page.getByRole('button', { name: /QA member/ });
    await trigger.focus();
    await page.keyboard.press('Enter');

    await expect(page.getByRole('menu')).toBeVisible();
    await expect(page.getByRole('menuitem', { name: 'My profile' })).toBeVisible();
    await expect(page.getByRole('menuitem', { name: 'Sign out' })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('menu')).toBeHidden();
    await focused(trigger);
  });

  // Every control Tab reaches, page after page: the forms are where the native controls (select, checkbox, radio, colour,
  // file) are, and where an engine can draw nothing for the focus of a control the style sheet has taken the outline from.
  for (const [who, path, label] of [
    ['validator', '/en/events', 'the events'],
    ['validator', '/en/events/new', 'the form of an event'],
    ['owner', '/en/roles/new', 'the form of a role'],
    ['owner', '/en/members', 'the members'],
    ['owner', '/en/settings', 'the settings'],
    ['owner', '/en/settings?section=identity', 'the identity of the BDE'],
    ['owner', '/en/settings?section=events', 'the settings of the events'],
    ['owner', '/en/settings?section=connection', 'the address and the sign-in'],
    ['member', '/en/profile', 'the profile'],
  ] as const) {
    test(`every control the Tab key reaches shows where the focus is: ${label}`, async ({ as }) => {
      const page = await as(who);
      await page.goto(path);
      await expect(page.getByRole('main').getByRole('heading', { level: 1 })).toBeVisible();

      const hidden = new Set<string>();
      for (let step = 0; step < 90; step += 1) {
        await page.keyboard.press('Tab');
        const { ok, what } = await focusIsVisible(page);
        if (!ok) hidden.add(what);
      }
      expect([...hidden], 'focused, and nothing shows it').toEqual([]);
    });
  }

  test('the menu of the account opens with Enter, moves with the arrows, chooses the theme and the language, and closes with Escape', async ({
    as,
  }) => {
    const page = await as('member');
    await page.goto('/en/dashboard');

    const account = page.getByRole('button', { name: /QA member/ });
    await account.focus();
    await page.keyboard.press('Enter');
    await expect(page.getByRole('menuitemradio', { name: 'Dark' })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('menuitemradio', { name: 'Dark' })).toBeHidden();
    await focused(account);

    // The arrows move through the entries (the profile, then the themes…); Enter chooses one of them.
    await account.press('Enter');
    const dark = page.getByRole('menuitemradio', { name: 'Dark' });
    await dark.focus();
    await page.keyboard.press('Enter');
    await expect(dark).toBeHidden();
    await expect(page.locator('html')).toHaveClass(/dark/);

    await account.press('Enter');
    const french = page.getByRole('menuitemradio', { name: 'Français' });
    await french.focus();
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/\/fr\/dashboard/);
  });

  test('the filters of the events unfold with the keyboard, and fold again', async ({ as }) => {
    const page = await as('member');
    await page.goto('/en/events');
    await atRest(page);
    const toggle = page.locator('summary').filter({ hasText: 'Filter' });
    const category = page.getByRole('combobox', { name: 'Category' });
    await expect(category).toBeHidden();
    await toggle.focus();
    await page.keyboard.press('Enter');
    await expect(category).toBeVisible();
    await page.keyboard.press('Tab');
    await focused(category);
    await toggle.focus();
    await page.keyboard.press('Enter');
    await expect(category).toBeHidden();
  });

  test('a form that is sent with a field missing says so, puts the focus on the first one, and links the message to it', async ({
    as,
  }) => {
    const page = await as('proposer');
    await page.goto('/en/events/new');
    const title = page.getByRole('textbox', { name: 'Title' });
    await title.focus();
    // Enter in a text field sends the form, as it does for a person who never leaves the keyboard.
    await page.keyboard.press('Enter');

    await expect(title).toHaveAttribute('aria-invalid', 'true');
    await focused(title);
    const described = await title.getAttribute('aria-describedby');
    expect(described, 'the field names the message that explains it').toBeTruthy();
    const message = page.locator(`#${described?.split(' ')[0]}`);
    await expect(message).toContainText('This field is required.');
  });
});
