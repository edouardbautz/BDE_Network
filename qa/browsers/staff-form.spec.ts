import type { Page } from '@playwright/test';
import { chooseCategory, showWholeForm } from './event-form';
import { expect, test } from './fixtures';
import { atRest } from './rest';
import { answerStaff } from './staff-fields';

/**
 * A staff that receives the events by a form of its own, in every engine: an owner says so in the settings and tries the form, somebody who
 * validates confirms an event, opens the form already filled and says it is sent, changes the event and is asked to send it again. The
 * site of the form is played here (`page.route`): nothing is ever sent to a real one, and what the form receives is read from the address.
 */

const FORM = 'https://forms.example.org/staff';
const EVENT_PAGE = /\/en\/events\/(?!new)[^/?]+$/;
const aDayAhead = (days: number) =>
  new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);

const settingsBar = (page: Page) => page.getByRole('region', { name: 'Unsaved changes' });
const ways = (page: Page) => page.getByRole('radio', { name: /^By its own form/ });
const sending = (page: Page) =>
  page.getByRole('heading', { name: 'Sending to the staff', level: 3 });

async function save(page: Page) {
  await settingsBar(page).getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('Saved', { exact: true })).toBeVisible();
  await expect(settingsBar(page)).toHaveCount(0);
  await atRest(page);
}

/** The publication on the intra, then the way the staff receives the events; off in the other order. */
async function setStaffForm(page: Page, on: boolean) {
  const openSettings = async () => {
    await page.goto('/en/settings?section=events');
    const toggle = page.getByRole('switch', { name: 'Publish events on the 42 intra' });
    await expect(toggle).toBeVisible();
    await atRest(page);
    return toggle;
  };
  let toggle = await openSettings();
  const published = async () => (await toggle.getAttribute('aria-checked')) === 'true';
  if (on && !(await published())) {
    await toggle.click();
    await save(page);
    toggle = await openSettings();
  }
  if (await published()) {
    await page.goto('/en/settings?section=staff');
    const way = on ? ways(page) : page.getByRole('radio', { name: /^On the platform/ });
    await expect(way).toBeVisible();
    await atRest(page);
    if (!(await way.isChecked())) {
      await way.check();
      if (on) {
        await page.getByLabel('Address of the form').fill(FORM);
        // an address of another site is another kind of form: this one takes its fields as Airtable does
        await page.getByText('Sending options', { exact: true }).click();
        await page.getByLabel('Kind', { exact: true }).selectOption('airtable');
        await page.getByRole('button', { name: 'Model', exact: true }).click();
        await page.getByRole('button', { name: '42 Nice (Airtable)' }).click();
      }
      await save(page);
    }
    toggle = await openSettings();
  }
  if (!on && (await published())) {
    await toggle.click();
    await save(page);
  }
}

/** Plays the site of the form, and gives the addresses it was opened with. */
async function playForm(page: Page): Promise<URL[]> {
  const opened: URL[] = [];
  await page.context().route('https://forms.example.org/**', async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname === '/staff') {
      expect(route.request().method()).toBe('GET');
      // the form is not told which page of the platform it was opened from
      expect(route.request().headers().referer).toBeUndefined();
      opened.push(url);
    }
    await route.fulfill({
      contentType: 'text/html',
      body: '<!doctype html><html lang="en"><title>Form</title><h1>Form</h1></html>',
    });
  });
  return opened;
}

async function openForm(page: Page, name: string, opened: URL[]): Promise<URLSearchParams> {
  const before = opened.length;
  const [tab] = await Promise.all([
    page.waitForEvent('popup'),
    page.getByRole('button', { name }).click(),
  ]);
  await expect(tab.getByRole('heading', { name: 'Form' })).toBeVisible();
  await tab.close();
  expect(opened).toHaveLength(before + 1);
  return opened.at(-1)!.searchParams;
}

test.describe('a staff that has a form of its own', () => {
  test('an event is sent by the filled form, said to be sent, changed and sent again', async ({
    as,
  }, testInfo) => {
    test.slow();
    const engine = testInfo.project.name;
    const title = `Form & « jeux » ${engine} ${Date.now().toString(36)}`;
    const day = aDayAhead(45);
    const owner = await as('owner');
    let address = '';
    try {
      await setStaffForm(owner, true);

      // the owner tries it: an invented event, in another tab
      const tried = await playForm(owner);
      await owner.goto('/en/settings?section=staff');
      await atRest(owner);
      const example = await openForm(owner, 'Try the form', tried);
      expect([...example.keys()]).toHaveLength(14);

      // whoever validates writes and confirms; the last step says what is left to do
      const author = await as('validator');
      const opened = await playForm(author);
      await author.goto(`/en/events/new?date=${day}`);
      await expect(author.getByRole('heading', { name: 'New event', level: 1 })).toBeVisible();
      await showWholeForm(author);
      await author.getByRole('textbox', { name: 'Title' }).fill(title);
      await chooseCategory(author, 'Sport');
      await author.getByRole('textbox', { name: 'Start' }).fill(`${day}T19:00`);
      await author.getByRole('textbox', { name: 'End' }).fill(`${day}T21:30`);
      await author.getByRole('textbox', { name: 'Location' }).fill('Gymnase');
      await author.getByRole('textbox', { name: 'Description' }).fill('Une **soirée** = jeux & co');
      await answerStaff(author, {
        audience: 'Étudiants',
        people: '40',
        waitingList: 'Yes',
        kind: 'meet-meet-up',
        hours: '12',
        words: ['jeux'],
      });
      await author
        .getByRole('combobox', { name: 'What to do with this event?' })
        .selectOption('CONFIRMED');
      await author.getByRole('button', { name: 'Create and confirm' }).click();
      await expect(author).toHaveURL(EVENT_PAGE);
      address = new URL(author.url()).pathname;

      // it is among those to send, and the form opens with what the event says
      await author.goto('/en/events/intra');
      await expect(author.getByRole('link', { name: title })).toBeVisible();
      await author.goto(address);
      await expect(sending(author)).toBeVisible();
      await expect(author.getByText('To send', { exact: true })).toBeVisible();
      await atRest(author);
      const filled = await openForm(author, 'Open the filled form', opened);
      expect(Object.fromEntries(filled)).toMatchObject({
        "prefill_Nom de l'event": title,
        'prefill_Disponible pour ?': 'Etudiants',
        'prefill_Date de début': day,
        'prefill_Heure de début': '19:00',
        'prefill_Heure de fin': '21:30',
        "prefill_Description de l'event": 'Une **soirée** = jeux & co',
        prefill_Genre: 'Meet / meet_up',
        prefill_Waitlist: 'true',
        'prefill_Nombre max de personnes': '40',
      });

      // back on the page: nothing is sent before the person says so
      await expect(author.getByText('Did you send the form?')).toBeVisible();
      await expect(author.getByText('To send', { exact: true })).toBeVisible();
      await author.getByRole('button', { name: 'Yes, it is sent' }).click();
      await expect(author.getByText('Sent', { exact: true })).toBeVisible();
      await expect(author.getByRole('button', { name: 'Open the filled form' })).toHaveCount(0);

      // a change asks for another sending, and says what changed
      await author.goto(`${address}/edit`);
      await expect(author.getByRole('textbox', { name: 'Location' })).toHaveValue('Gymnase');
      await atRest(author);
      await author.getByRole('textbox', { name: 'Location' }).fill('Amphithéâtre');
      await author.getByRole('button', { name: /^Save/ }).click();
      await expect(author).toHaveURL(new RegExp(`${address}(\\?|$)`));
      await expect(author.getByText('To send again', { exact: true })).toBeVisible();
      await expect(author.getByText(/Gymnase.*Amphithéâtre/)).toBeVisible();
      await author.getByRole('button', { name: 'The staff already knows' }).click();
      await expect(author.getByText('Sent', { exact: true })).toBeVisible();

      // who only reads the events is shown nothing of it
      const member = await as('member');
      await member.goto(address);
      await expect(member.getByRole('heading', { name: title, level: 1 })).toBeVisible();
      await atRest(member);
      await expect(sending(member)).toHaveCount(0);
    } finally {
      if (address) {
        await owner.goto(address);
        await owner.getByRole('button', { name: 'Delete' }).click();
        await owner
          .getByRole('dialog')
          .getByRole('button', { name: 'Yes, delete permanently' })
          .click();
        // it had been sent: whoever deletes it is told that the staff has to know
        await expect(owner).toHaveURL(/\/en\/events(\?|$)/);
        await expect(owner.getByText(/staff/i).first()).toBeVisible();
      }
      await setStaffForm(owner, false);
    }
  });

  test('the settings and the page of an event fit a phone without scrolling sideways', async ({
    as,
  }) => {
    const owner = await as('owner', { viewport: { width: 390, height: 800 } });
    const scrolls = () =>
      owner.evaluate(
        () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
      );
    try {
      await setStaffForm(owner, true);
      await owner.goto('/en/settings?section=staff');
      await expect(owner.getByLabel('Address of the form')).toHaveValue(FORM);
      await atRest(owner);
      expect(await scrolls()).toBe(false);
      await owner.goto('/en/events/intra');
      await atRest(owner);
      await owner.locator('main a[data-row-link]').first().click();
      await expect(sending(owner)).toBeVisible();
      await atRest(owner);
      expect(await scrolls()).toBe(false);
    } finally {
      await setStaffForm(owner, false);
    }
  });
});
