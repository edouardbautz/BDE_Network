/** What a browser sends for ten languages with their regions and weights is under 200 characters. */
export const MAX_ACCEPT_LANGUAGE = 500;

/**
 * The languages a visitor asks for, no longer than any browser writes them. The routing compares each one with ours to choose the language of an
 * address that has none, which anybody may ask for without an account, and the server accepts a header of 16 kB: thousands of languages took over
 * 300 ms of its one thread for each request (GHSA-xg96-vg5r-gpm6), and still 150 with the version of next-intl that has the fix. They come in the
 * order of preference: the first ones are kept, and none is cut in two.
 */
export function limitAcceptLanguage(header: string): string {
  if (header.length <= MAX_ACCEPT_LANGUAGE) return header;
  const kept = header.slice(0, MAX_ACCEPT_LANGUAGE + 1);
  return kept.slice(0, Math.max(0, kept.lastIndexOf(',')));
}
