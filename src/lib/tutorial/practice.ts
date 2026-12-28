import { headers } from 'next/headers';
import { unstable_rethrow } from 'next/navigation';

/**
 * What makes a training page harmless, whatever its buttons do: **a request to change something that comes from one is nobody's**.
 *
 * A server action is a POST to the address of the page it is asked from. The proxy marks every POST to a training page (it sees the address;
 * an action does not), and `getEffectiveSession` answers a marked request like a visitor's: every page, every action and every check of a right
 * is built on it, so each refuses with no line to remember in it, those written after this one included. The training pages give their
 * components functions of the browser and never ask the server for anything: this is what holds if one day one does.
 *
 * The mark can only take rights away, so one that a visitor sends is left as it is. It must be: Next.js hands an action that the page does not hold
 * to a page that does, by a request of its own, which carries the headers of the first one and not its address.
 */
export const PRACTICE_HEADER = 'x-bde-practice';

const PRACTICE_PATH = /^\/(?:fr|en)\/tutorial(?:\/|$)/;

export const isPracticeWrite = (method: string, pathname: string) =>
  method !== 'GET' && method !== 'HEAD' && PRACTICE_PATH.test(pathname);

export async function isPracticeRequest(): Promise<boolean> {
  try {
    return (await headers()).has(PRACTICE_HEADER);
  } catch (error) {
    unstable_rethrow(error); // what Next.js throws to say that a page is dynamic
    return false; // no request at all: a script, a test
  }
}
