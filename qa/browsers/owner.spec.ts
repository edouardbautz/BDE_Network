import { expect, test } from './fixtures';
import { solidPng } from './png';
import { atRest } from './rest';

/**
 * The owner, in every engine: every page of the board opens, and the one place where a file travels from the browser to the
 * platform, the logo (a file input, a preview, an upload, a confirmation to go back), works in each engine's own way.
 */

const BOARD = [
  ['/en/dashboard', /^Home · /],
  ['/en/events', /^Events · /],
  ['/en/events/review', /^To validate · /],
  ['/en/members', /^Members · /],
  ['/en/roles', /^Roles · /],
  ['/en/audit-log', /^History · /],
  ['/en/settings', /^Settings · /],
  ['/en/notifications', /^Notifications · /],
  ['/en/profile', /^My profile · /],
] as const;

test.describe('an owner', () => {
  test('opens every page of the board, from the menu and by address', async ({ as }) => {
    const page = await as('owner');
    for (const [path, title] of BOARD) {
      await page.goto(path);
      await expect(page, path).toHaveTitle(title);
      await expect(page.getByRole('main').getByRole('heading', { level: 1 }), path).toBeVisible();
      // Leaving a page whose links are still being prefetched is the test's own doing: WebKit words the interrupted fetch as an
      // exception of the page it came from ("access control checks", "Load failed"). Each page is at rest before the next address.
      await atRest(page);
    }

    // The menu lists them too, with the proposals waiting counted for those who validate.
    await page.goto('/en/dashboard');
    const menu = page.getByRole('navigation', { name: 'Navigation' });
    // what the rail prints under each icon: one short word, and four entries for the person who may open everything
    const rail = menu.getByRole('link');
    await expect(rail).toHaveCount(4);
    for (const [index, name] of [
      /^Home$/,
      /^Events \d+ proposals? to validate/,
      /^Members \d+ (person asks|people ask) for access$/,
      /^Settings$/,
    ].entries()) {
      await expect(rail.nth(index)).toHaveAccessibleName(name);
    }
  });

  test('reaches what left the menu: the tabs of a section, and the lines of the settings', async ({
    as,
  }) => {
    const page = await as('owner');
    await page.goto('/en/events');
    await atRest(page);
    const events = page.getByRole('main').getByRole('navigation', { name: 'Events' });
    await events.getByRole('link', { name: /^To validate/ }).click();
    await expect(page.getByRole('heading', { name: 'To validate', level: 1 })).toBeVisible();
    await expect(events.getByRole('link', { name: /^To validate/ })).toHaveAttribute(
      'aria-current',
      'page',
    );
    await atRest(page);

    await page.goto('/en/members');
    await atRest(page);
    await page
      .getByRole('main')
      .getByRole('navigation', { name: 'Members' })
      .getByRole('link', { name: 'Roles' })
      .click();
    await expect(page.getByRole('heading', { name: 'Roles', level: 1 })).toBeVisible();
    await atRest(page);

    // each line opens its subject, under its own name, and there is a way back to the list
    for (const line of [
      'Name, logo and colour',
      'Events',
      'Notifications',
      'Owners',
      'Accepted campuses',
      'History',
      'Backups',
      'Address and sign-in with 42',
      'Features and versions',
    ]) {
      await page.goto('/en/settings');
      await atRest(page);
      await page.getByRole('main').getByRole('link', { name: line, exact: true }).click();
      await expect(page.getByRole('heading', { name: line, level: 1 })).toBeVisible();
      await atRest(page);
      await page.getByRole('main').getByRole('link', { name: 'Settings', exact: true }).click();
      await expect(page.getByRole('heading', { name: 'Settings', level: 1 })).toBeVisible();
      await atRest(page);
    }
  });

  for (const locale of ['fr', 'en']) {
    test(`reads every name of the menu and of the shortcuts uncut (${locale})`, async ({ as }) => {
      const page = await as('owner');
      for (const [width, height] of [
        [1440, 900],
        [390, 844],
        [360, 740],
      ] as const) {
        await page.setViewportSize({ width, height });
        await page.goto(`/${locale}/dashboard`);
        await atRest(page);
        // A name is one line, or breaks between two words: never in the middle of a word.
        const cut = await page.evaluate(() => {
          const names = document.querySelectorAll(
            'nav a span, nav a, main section ul a, main section ul a > span:last-child',
          );
          return [...names]
            .filter((name) => name.children.length === 0 && name.getClientRects().length > 0)
            .filter((name) => !name.classList.contains('sr-only') && !name.ariaHidden)
            .flatMap((name) => {
              const text = name.firstChild as Text | null;
              return [...(text?.data ?? '').matchAll(/\S+/g)]
                .filter(({ 0: word, index }) => {
                  const range = document.createRange();
                  range.setStart(text!, index);
                  range.setEnd(text!, index + word.length);
                  return new Set([...range.getClientRects()].map(({ top }) => top)).size > 1;
                })
                .map(({ 0: word }) => word);
            });
        });
        expect(cut, `${width} px`).toEqual([]);
      }
    });
  }

  test('uploads a logo, sees it in the menu, and goes back to the default one', async ({ as }) => {
    const page = await as('owner');
    await page.goto('/en/settings?section=identity');
    const region = page.getByRole('region', { name: 'Logo' });
    await expect(region.getByText('The logo that comes with the platform')).toBeVisible();

    try {
      // A real PNG, chosen the way a person does: through the file input behind the button.
      await region.locator('input[type=file]').setInputFiles({
        name: 'logo.png',
        mimeType: 'image/png',
        buffer: solidPng(128, [15, 118, 110]),
      });
      // The picture shown is the chosen file itself, before anything is sent.
      await expect(region.getByText('Preview of the new logo')).toBeVisible();
      await expect(region.getByRole('img', { name: 'Current logo' })).toHaveAttribute(
        'src',
        /^blob:/,
      );
      await page.getByRole('button', { name: 'Save', exact: true }).click();
      await expect(region.getByText("Your BDE's logo")).toBeVisible();

      // The address of the image is the platform's own, and the browser really draws it (128 pixels wide).
      const current = region.getByRole('img', { name: 'Current logo' });
      await expect(current).toHaveAttribute('src', /\/api\/logo\?v=[a-f0-9]{16}/);
      await expect
        .poll(() => current.evaluate((image: HTMLImageElement) => image.naturalWidth))
        .toBe(128);

      // What is served is the image, and nothing a browser could take for a page.
      const src = (await current.getAttribute('src')) ?? '';
      const served = await page.request.get(src);
      expect(served.status()).toBe(200);
      expect(served.headers()['content-type']).toBe('image/png');
      expect(served.headers()['x-content-type-options']).toBe('nosniff');
      expect(served.headers()['content-security-policy']).toBe("default-src 'none'; sandbox");
    } finally {
      // Whatever happened above, the platform is left with the logo it came with. The page is drawn and at rest before it is
      // asked what it shows: `isVisible()` answers at once and does not wait, and an answer given too early ("no button to go
      // back") left the uploaded logo in place for the journey that follows, which then failed on a logo it never uploaded.
      await page.goto('/en/settings?section=identity');
      const logo = page.getByRole('region', { name: 'Logo' });
      await expect(logo).toBeVisible();
      await atRest(page);
      const back = logo.getByRole('button', { name: 'Back to the default logo' });
      if (await back.isVisible()) {
        await back.click();
        await page
          .getByRole('dialog')
          .getByRole('button', { name: 'Back to the default logo' })
          .click();
        await expect(logo.getByText('The logo that comes with the platform')).toBeVisible();
        // what the platform holds, not what this page shows: read again
        await atRest(page);
        await page.reload();
        await expect(logo.getByText('The logo that comes with the platform')).toBeVisible();
      }
    }
  });

  test('is refused a file that is not an image, whatever its name says', async ({ as }) => {
    const page = await as('owner');
    await page.goto('/en/settings?section=identity');
    const region = page.getByRole('region', { name: 'Logo' });
    // The platform starts with the logo it came with: if not, the journey before this one left its own (and says so here).
    await expect(region.getByText('The logo that comes with the platform')).toBeVisible();
    await region.locator('input[type=file]').setInputFiles({
      name: 'logo.png',
      mimeType: 'image/png',
      buffer: Buffer.from('<html><script>alert(1)</script></html>'),
    });
    // The platform reads the bytes, not the name: a page called logo.png is not a PNG.
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(region.getByText(/Format not accepted/)).toBeVisible();
    // And nothing was stored: the default logo is still the one in use.
    await page.reload();
    await expect(
      page.getByRole('region', { name: 'Logo' }).getByText('The logo that comes with the platform'),
    ).toBeVisible();
  });
});
