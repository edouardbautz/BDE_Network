/**
 * Where the person stands, in the browser. The account is the reference (it is kept from one device to another); the tab keeps a copy, because
 * the click that finishes a step often loads the next page at once, before the server has written the step down.
 */
export interface SavedProgress {
  state: 'ACTIVE' | 'LATER' | 'DONE';
  step: number;
}

const KEY = 'bde-tutorial';

export function rememberStep(who: string, step: number | null): void {
  try {
    if (step === null) sessionStorage.removeItem(KEY);
    else sessionStorage.setItem(KEY, `${who} ${step}`);
  } catch {
    // no storage (a private window): the account is enough, one step late at worst
  }
}

/** The step this tab was at, or null. The number of steps itself: the last one is done, and its screen was not closed. */
export function recallStep(who: string, steps: number): number | null {
  try {
    const [owner, step] = (sessionStorage.getItem(KEY) ?? '').split(' ');
    const kept = step === undefined ? NaN : Number(step);
    return owner === who && Number.isInteger(kept) && kept >= 0 && kept <= steps ? kept : null;
  } catch {
    return null; // see above
  }
}

/** Writes it down on the account. `keepalive`: the page may be on its way out. A failure is not worth a word: the tutorial goes on. */
export async function saveProgress(progress: SavedProgress): Promise<void> {
  try {
    await postProgress(progress);
  } catch {
    // offline: the tab remembers
  }
}

const postProgress = (progress: { state: SavedProgress['state']; step?: number }) =>
  fetch('/api/me/tutorial', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(progress),
    keepalive: true,
  });

/** Takes the tutorial up where the account left it, or from the start once it was finished. Answers the page to open. */
export async function resumeTutorial(): Promise<string> {
  const response = await postProgress({ state: 'ACTIVE' });
  if (!response.ok) throw new Error('The tutorial could not be opened');
  rememberStep('', null);
  return ((await response.json()) as { href: string }).href;
}
