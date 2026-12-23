import { expect, test } from './fixtures';
import { solidPng } from './png';
import { atRest } from './rest';

/**
 * The owner, in every engine: every page of the board opens, and the one place where a file travels from the browser to the
 * platform, the logo (a file input, a preview, an upload, a confirmation to go back), works in each engine's own way.
 */

const BOARD = [
  ['/en/dashboard', /^Dashboard · /],
  ['/en/events', /^Events · /],
  ['/en/events/review', /^To validate · /],
  ['/en/members', /^Member management · /],
  ['/en/roles', /^Roles · /],
  ['/en/audit-log', /^Audit log · /],
  ['/en/settings', /^Settings · /],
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
    // what the rail prints under each icon: one short word
    for (const name of ['Home', 'Events', 'Members', 'Roles', 'Log', 'Settings']) {
      await expect(menu.getByRole('link', { name, exact: true })).toBeVisible();
    }
    await expect(
      menu.getByRole('link', { name: /^To validate \d+ proposals? to validate$/ }),
    ).toBeVisible();
  });

  test('uploads a logo, sees it in the menu, and goes back to the default one', async ({ as }) => {
    const page = await as('owner');
    await page.goto('/en/settings');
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
      await page.goto('/en/settings');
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
    await page.goto('/en/settings');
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
