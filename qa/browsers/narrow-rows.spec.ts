import { expect, test } from './fixtures';
import { atRest } from './rest';

/**
 * What a phone squeezes. A flex item shrinks when the text beside it is long: the name of a role was written letter under letter next to
 * its description, a small icon lost half its width next to a sentence of two lines, and the name of a category was cut in its field.
 */
const PHONE = { viewport: { width: 375, height: 740 } };

test('the name of a role is not broken by its description', async ({ as }) => {
  const page = await as('owner', PHONE);
  await page.goto('/en/roles');
  await atRest(page);
  const broken = await page.locator('td:first-child span.font-semibold').evaluateAll((names) =>
    names
      .map((name) => {
        const range = document.createRange();
        range.selectNodeContents(name);
        return {
          name: name.textContent ?? '',
          lines: new Set([...range.getClientRects()].map((rect) => Math.round(rect.top))).size,
        };
      })
      .filter(({ name, lines }) => lines > name.trim().split(/\s+/).length),
  );
  expect(broken).toEqual([]);
});

for (const path of ['/en/events?view=list', '/en/events/review', '/en/events/qa-fx-series']) {
  test(`the icons keep their shape on ${path}`, async ({ as }) => {
    const page = await as('owner', PHONE);
    await page.goto(path);
    await atRest(page);
    const icons = page.locator('main svg.lucide:visible');
    expect(await icons.count()).toBeGreaterThan(3);
    const squeezed = await icons.evaluateAll((all) =>
      all
        .map((icon) => ({ icon, box: icon.getBoundingClientRect() }))
        .filter(({ box }) => Math.abs(box.width - box.height) > 0.5)
        .map(({ icon, box }) => `${icon.getAttribute('class')} ${box.width}×${box.height}`),
    );
    expect(squeezed).toEqual([]);
  });
}

test('the name of a category is read whole in its field', async ({ as }) => {
  const page = await as('owner', PHONE);
  await page.goto('/fr/settings?section=events'); // the longest words
  await atRest(page);
  const names = page.locator('[aria-labelledby="settings-events-categories"] input[maxlength]');
  expect(await names.count()).toBeGreaterThan(1);
  const cut = await names.evaluateAll((fields) =>
    (fields as HTMLInputElement[])
      .filter((field) => field.scrollWidth > field.clientWidth + 1)
      .map((field) => field.value),
  );
  expect(cut).toEqual([]);
});
