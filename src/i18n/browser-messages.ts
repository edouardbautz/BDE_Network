/**
 * What the browser gets of the catalog. The whole of it (34 KiB on the wire) used to travel inside every page: now each page carries
 * the words of the components it runs in the browser, and nothing else. Everything a Server Component writes is already in the HTML.
 *
 * - `SHELL_MESSAGES` are given by the root layout: what is drawn around any page (the account menu, the language, the error page) and the
 *   two buttons of the confirmation dialog, which most pages have.
 * - A page gives the rest around the components that need it: `<ClientMessages of={['events.form']}>` (client-messages.tsx).
 *
 * `browser-messages.test.ts` reads the source and fails when a component of the browser asks for words its page does not give.
 */
export const SHELL_MESSAGES: readonly string[] = [
  'confirmDialog',
  'errorPages',
  'language',
  'theme',
];

type Node = Record<string, unknown>;

/** The parts of the catalog at these dotted paths, in the same tree. A path the catalog does not have is a mistake. */
export function pickMessages(messages: Node, paths: readonly string[]): Node {
  const picked: Node = {};
  for (const path of paths) {
    const keys = path.split('.');
    const last = keys.pop()!;
    let from = messages;
    let to = picked;
    for (const key of keys) {
      from = (from[key] ?? {}) as Node;
      // a copy of the level, so that a branch taken whole by another path is never written to
      to = to[key] = { ...(to[key] as Node | undefined) };
    }
    if (from[last] === undefined) throw new Error(`No message at "${path}"`);
    to[last] = from[last];
  }
  return picked;
}
