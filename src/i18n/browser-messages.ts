/** The parts of the catalog that only Server Components read: they stay on the server, because what the browser gets travels with every
 * page. A client component that uses one shows its key: `browser-messages.test.ts` fails before that. */
export const SERVER_ONLY_NAMESPACES: readonly string[] = ['auditLog'];

export function browserMessages<Messages extends object>(messages: Messages): Partial<Messages> {
  return Object.fromEntries(
    Object.entries(messages).filter(([namespace]) => !SERVER_ONLY_NAMESPACES.includes(namespace)),
  ) as Partial<Messages>;
}
