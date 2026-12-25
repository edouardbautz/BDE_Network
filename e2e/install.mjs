// covers: setup.submitCode, setup.saveIdentity, setup.saveAddress, setup.verifyFortyTwo, setup.skipFortyTwoVerification
// covers: setup.loadCampuses, setup.saveCampuses, setup.checkOwner, setup.saveOwners, setup.saveModules
// covers: setup.saveNotifications, setup.testNotification, setup.finishInstallation
// End-to-end test of the installer, in a real browser (puppeteer-core drives the Chrome or Edge that is already
// installed: nothing is downloaded).
//
//   node e2e/install.mjs <platform address> <setup code>
//   CHROME_PATH=...        which browser (default: the usual places)
//   SHOTS=<folder>         where to save a screenshot of every step (optional)
//
// The platform must be a fresh one, started with FORTYTWO_API_URL pointing at e2e/mock-fortytwo.mjs.
import { existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import puppeteer from 'puppeteer-core';
import { CLIENT_ID, CLIENT_SECRET } from './mock-fortytwo.mjs';

const [base, code] = process.argv.slice(2);
if (!base || !code) {
  console.error('usage: node e2e/install.mjs <address> <setup code>');
  process.exit(2);
}

const CANDIDATES = [
  process.env.CHROME_PATH,
  '/usr/bin/google-chrome',
  '/usr/bin/google-chrome-stable',
  '/usr/bin/chromium',
  '/usr/bin/chromium-browser',
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
].filter(Boolean);
const executablePath = CANDIDATES.find((path) => existsSync(path));
if (!executablePath) {
  console.error('No Chrome or Edge found: set CHROME_PATH.');
  process.exit(2);
}

/** The address of a Discord webhook typed in the installer: it must show nowhere after. */
const WEBHOOK = 'https://discord.com/api/webhooks/123456789/e2ewebhooksecret';

const shots = process.env.SHOTS;
if (shots) mkdirSync(shots, { recursive: true });

const browser = await puppeteer.launch({
  executablePath,
  headless: true,
  // Chrome without a screen says it has no pointer that hovers, on a server: the styles under the pointer would never show.
  args: [
    '--no-sandbox',
    '--blink-settings=primaryHoverType=2,availableHoverTypes=2,primaryPointerType=4,availablePointerTypes=4',
  ],
  // A busy runner can take longer than the 30 s allowed by default to start the browser.
  timeout: 120000,
});
const page = await browser.newPage();
await page.setViewport({ width: 900, height: 1000 });
await page.setExtraHTTPHeaders({ 'Accept-Language': 'fr' });
page.setDefaultTimeout(20000);

let count = 0;
const shot = async (name) => {
  if (shots)
    await page.screenshot({ path: join(shots, `${String(++count).padStart(2, '0')}-${name}.png`) });
};
const step = (message) => console.log(`✓ ${message}`);
const fail = (message) => {
  throw new Error(message);
};
const text = () => page.evaluate(() => document.body.innerText);
const clickButton = async (label) => {
  const handle = await page.evaluateHandle(
    (wanted) =>
      [...document.querySelectorAll('button, a')].find((el) =>
        el.textContent?.trim().startsWith(wanted),
      ),
    label,
  );
  const element = handle.asElement();
  if (!element) fail(`no button "${label}"`);
  await element.click();
};
/** Empties a field the way a person does: select everything, delete. */
const clear = async (selector) => {
  await page.focus(selector);
  await page.keyboard.down('Control');
  await page.keyboard.press('KeyA');
  await page.keyboard.up('Control');
  await page.keyboard.press('Backspace');
};
const waitText = (needle) =>
  page.waitForFunction((value) => document.body.innerText.includes(value), {}, needle);

try {
  // Before the code, nothing of the platform shows, whatever address is asked.
  await page.goto(`${base}/fr`, { waitUntil: 'networkidle0' });
  if (!page.url().endsWith('/fr/setup')) fail(`/fr did not go to the installer: ${page.url()}`);
  await page.waitForSelector('#setup-code');
  await shot('code');
  step('visitors are sent to the installer, which asks for the code');

  await page.type('#setup-code', 'AAAA-AAAA');
  await clickButton('Continuer');
  await waitText("Ce code n'est pas le bon");
  step('a wrong code is refused');

  await page.type('#setup-code', code);
  await clickButton('Continuer');
  await page.waitForSelector('#setup-name');
  await shot('identity');
  step('the right code opens the installer');

  // 1. the BDE
  await page.type('#setup-name', 'BDE Test');
  await clickButton('Continuer');
  await page.waitForSelector('#setup-address');
  step('1. identity');

  // 2. the address (the one the browser used is proposed; this computer is always written localhost)
  await shot('address');
  const proposed = await page.$eval('#setup-address', (input) => input.value);
  const browserAddress = new URL(base);
  const wanted = `${browserAddress.protocol}//${/^127\./.test(browserAddress.hostname) ? 'localhost' : browserAddress.hostname}:${browserAddress.port}`;
  if (proposed !== wanted) fail(`the address proposed is ${proposed}, expected ${wanted}`);
  // The browser is on another name than the proposed one (CI opens 127.0.0.1): the person is warned, not blocked.
  if (wanted !== browserAddress.origin) await waitText("Ce n'est pas l'adresse de ce navigateur");
  // 0.0.0.0 is where the server listens, never an address: refused, with a reason, whatever the browser is on.
  await clear('#setup-address');
  await page.type('#setup-address', `http://0.0.0.0:${browserAddress.port}`);
  await clickButton('Continuer');
  await waitText("0.0.0.0 n'est pas une adresse de site");
  await clear('#setup-address');
  await page.type('#setup-address', proposed);
  await clickButton('Continuer');
  await page.waitForSelector('#setup-uid');
  step('2. address (never 0.0.0.0, a different browser address is flagged)');

  // 3. the 42 application: a wrong pair first
  await page.type('#setup-uid', CLIENT_ID);
  await page.type('#setup-secret', 's-s4t2ud-not-the-right-secret');
  // a secret is typed in a field that is not of the type password, which tells the managers to leave it alone: there is no login on the
  // page for a browser to fill or to offer to save (the user of the mail server was filled, and a saved password put in a webhook)
  if (await page.$('input[type="password"]'))
    fail('a field of the installer is of the type password');
  const secretField = await page.$eval('#setup-secret', (el) => ({
    type: el.type,
    off: el.autocomplete,
    ignore: el.dataset['1pIgnore'],
    dots: getComputedStyle(el).getPropertyValue('-webkit-text-security'),
  }));
  if (
    secretField.type !== 'text' ||
    secretField.off !== 'off' ||
    secretField.ignore !== 'true' ||
    secretField.dots !== 'disc'
  )
    fail(
      `the secret of the 42 application is not an unmanaged masked field: ${JSON.stringify(secretField)}`,
    );
  await clickButton('Vérifier avec 42');
  await waitText('42 refuse ces identifiants');
  await shot('42-refused');
  step('3. a wrong 42 secret is refused');
  await clear('#setup-secret');
  await page.type('#setup-secret', CLIENT_SECRET);
  await clickButton('Vérifier avec 42');
  await page.waitForSelector('#setup-campus-search');
  step('3. the right pair is accepted');

  // 4. campuses, from the list
  await page.type('#setup-campus-search', 'nic');
  await waitText('France');
  await shot('campuses');
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => document.querySelector('#setup-main-campus')?.value === 'Nice');
  await clickButton('Continuer');
  await page.waitForSelector('#setup-login');
  step('4. campuses (searched in the list, main campus and time zone chosen)');

  // 5. owners: an unknown login first
  await page.type('#setup-login', 'nobody');
  await clickButton('Ajouter');
  await waitText("n'existe pas sur l'intra");
  await clear('#setup-login');
  await page.type('#setup-login', 'alice');
  await clickButton('Ajouter');
  await page.waitForFunction(
    () =>
      document.body.innerText.includes('alice') &&
      !document.body.innerText.includes('Aucun propriétaire'),
  );
  await shot('owners');
  await clickButton('Continuer');
  step('5. owners (an unknown login is refused, a real one added)');

  // 6. modules, 7. notifications
  await waitText('Événements');
  await clickButton('Continuer');
  await waitText('Qui est prévenu, et où');
  // Nothing can be ticked before a channel is set up; typing a Discord address makes its column tickable, and the shortcut
  // of the column ticks every box of it (the events module is on: ten notifications, the two about the backups among them).
  const ticked = () => page.$$eval('input[type="checkbox"]:checked', (boxes) => boxes.length);
  const enabled = () =>
    page.$$eval('input[type="checkbox"]:not(:disabled)', (boxes) => boxes.length);
  if ((await enabled()) !== 0) fail('a box can be ticked before any channel is set up');
  await page.type('#setup-discord', WEBHOOK);
  if (await page.$('input[type="password"]'))
    fail('a field of the notifications is of the type password');
  for (const id of ['#setup-discord', '#setup-slack', '#setup-smtp-user', '#setup-smtp-password']) {
    const unmanaged = await page.$eval(
      id,
      (el) =>
        el.type !== 'password' && el.autocomplete === 'off' && el.dataset['1pIgnore'] === 'true',
    );
    if (!unmanaged) fail(`${id} can be filled or saved by a password manager`);
  }
  if ((await enabled()) !== 8)
    fail(`${await enabled()} boxes can be ticked with Discord set up, not 8`);
  // The title of a section is not a row: nothing changes under the pointer, while a notification lights up.
  const groundUnderPointer = async (selector) => {
    const cell = await page.waitForSelector(selector);
    const ground = () => cell.evaluate((node) => getComputedStyle(node).backgroundColor);
    await page.mouse.move(0, 0);
    await new Promise((resolve) => setTimeout(resolve, 400)); // the colour of a row fades
    const before = await ground();
    await cell.hover();
    await new Promise((resolve) => setTimeout(resolve, 400));
    return before !== (await ground());
  };
  if (await groundUnderPointer('tbody tr:first-child > *'))
    fail('the title of a section lights up under the pointer');
  if (!(await groundUnderPointer('tbody tr:nth-child(2) > *')))
    fail('a notification does not light up under the pointer');
  await clickButton('Discord : tout cocher');
  if ((await ticked()) !== 8)
    fail(`${await ticked()} boxes ticked by the shortcut of the column, not 8`);
  await shot('notifications');
  await clickButton('Continuer');
  step('6-7. modules and notifications (a column ticked once its channel is set up)');

  // 8. summary, then install
  await waitText('Récapitulatif');
  const summary = await text();
  for (const expected of ['BDE Test', 'Nice', 'alice', 'vérifiée par 42', 'Discord (8 types)']) {
    if (!summary.includes(expected)) fail(`the summary lacks "${expected}"`);
  }
  if (summary.includes(CLIENT_SECRET)) fail('the summary shows the 42 secret');
  if (summary.includes('e2ewebhooksecret')) fail('the summary shows the Discord address');
  await shot('summary');
  // A value with no space (the UID of 42 is 70 characters, a webhook or an address can be longer) stays in its card, on a computer and on a phone
  // (docs/design.md, "Long values"). The text is put in the page: the mock 42 only knows its own UID.
  for (const width of [900, 390]) {
    await page.setViewport({ width, height: 1000 });
    const leaks = await page.evaluate(() => {
      const list = document.querySelector('dl');
      if (!list) return ['no summary list'];
      const added = [];
      for (const value of list.querySelectorAll('dd')) {
        const node = document.createTextNode(`u-s4t2ud-${'4649158d0974c721'.repeat(10)}`);
        value.append(node);
        added.push(node);
      }
      const box = list.getBoundingClientRect();
      const problems = [];
      for (const value of list.querySelectorAll('dd')) {
        const range = document.createRange();
        range.selectNodeContents(value);
        const text = range.getBoundingClientRect();
        if (text.right > box.right + 1)
          problems.push(
            `${value.textContent?.slice(0, 20)} leaves the card by ${Math.round(text.right - box.right)}px`,
          );
      }
      const sideways = document.documentElement.scrollWidth - document.documentElement.clientWidth;
      if (sideways > 0) problems.push(`the page scrolls sideways by ${sideways}px`);
      for (const node of added) node.remove();
      return problems;
    });
    if (leaks.length > 0) fail(`the summary at ${width}px: ${leaks.join('; ')}`);
  }
  await page.setViewport({ width: 900, height: 1000 });
  await clickButton('Installer la plateforme');
  await waitText('Plateforme installée');
  // The command to go on with is the one of this platform: a container started with docker-compose.build.yml (BDE_IMAGE_SOURCE, set by
  // ci-browser.sh) is never told to start the published image, which can be older than its database.
  if (process.env.EXPECT_COMMAND) {
    const command = await page.$eval('#start-command', (node) => node.textContent);
    if (command !== process.env.EXPECT_COMMAND)
      fail(`the last page gives the command "${command}"`);
  }
  await shot('done');
  step('8. installed (and the secret never appeared in the page)');

  // The installer is gone for good, and the platform is there.
  const gone = await page.goto(`${base}/fr/setup`, { waitUntil: 'networkidle0' });
  if (gone?.status() !== 404) fail(`/fr/setup answers ${gone?.status()} after the installation`);
  await page.goto(`${base}/fr`, { waitUntil: 'networkidle0' });
  await waitText('Se connecter avec 42');
  await shot('login');
  // The 42 application is accepted (the stand-in server says so): the login page warns of nothing.
  if ((await page.$$('[role="alert"]')).length > 0) fail('the login page shows a warning');
  const title = await page.title();
  if (!title.includes('BDE Test')) fail(`the login page does not carry the new name: "${title}"`);
  step('the installer answers 404 now, and the login page carries the name of the BDE');

  console.log('\nAll good.');
} catch (error) {
  await shot('failure').catch(() => undefined);
  console.error(`\n✗ ${error.message}`);
  console.error(`  page: ${page.url()}`);
  console.error((await text().catch(() => '')).slice(0, 800));
  process.exitCode = 1;
} finally {
  await browser.close();
}
