import { networkRests } from './network.mjs';

/**
 * The form of a new event is in steps until somebody asks for everything on one page ("Show everything", which the platform keeps with
 * their account): a script that is about something else than the steps asks for it once, and finds it the next times.
 */
export async function wholeForm(page) {
  await page.waitForSelector('#title');
  if (await page.$('select#status')) return;
  await page.evaluate(() => {
    [...document.querySelectorAll('form button')]
      .find((button) => /^(Tout afficher|Show everything)$/.test(button.textContent.trim()))
      .click();
  });
  await page.waitForSelector('select#status');
  await networkRests(page, { idleTime: 500 });
}
