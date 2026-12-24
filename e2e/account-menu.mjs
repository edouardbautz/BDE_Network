// Opens the menu of the account, at the foot of the rail. The menu is fetched when somebody goes for its button, and its own button then takes the
// place of the one the page came with (src/components/on-demand/): a script that finds the button and presses it a few milliseconds later may
// hold the one that has just gone. A person presses what is under the pointer; a script finds it again.
const BUTTON = 'aside button[aria-haspopup="menu"]';

export async function openAccountMenu(page) {
  for (let attempt = 1; ; attempt++) {
    try {
      await page.click(BUTTON);
      break;
    } catch (error) {
      if (attempt >= 4 || !/detached|not clickable/i.test(error.message)) throw error;
    }
  }
  await page.waitForSelector('[role="menuitemradio"]');
}
