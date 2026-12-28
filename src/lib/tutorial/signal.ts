/** How a training page tells the tutorial that the action of the step was done, without knowing which step is on screen. In the browser only. */
const EVENT = 'bde:tutorial';

export const practised = (what: string) =>
  window.dispatchEvent(new CustomEvent(EVENT, { detail: what }));

export function onPractised(listener: (what: string) => void): () => void {
  const heard = (event: Event) => listener(String((event as CustomEvent<unknown>).detail));
  window.addEventListener(EVENT, heard);
  return () => window.removeEventListener(EVENT, heard);
}
