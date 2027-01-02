import {
  airtableBaseOf,
  googleFormAddress,
  readAirtable,
  readGoogleForm,
  type ImportProblem,
  type ReadField,
  type ReadTable,
} from '@/lib/events/staff-import';
import type { FetchLike } from '@/lib/setup/fortytwo';

// What the server asks another site to read a form, on an owner's click and never otherwise. The address is rebuilt from the identifier that
// was typed, so the server is never sent anywhere else than these three hosts, and what comes back is cut at two megabytes.

const TIMEOUT_MS = 5000;
const MAX_BYTES = 2_000_000;
const MAX_REDIRECTS = 3;

export const importFetch: FetchLike = (url, init) =>
  fetch(url, {
    ...init,
    redirect: 'manual',
    cache: 'no-store',
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });

/** The text of an answer, or null when it is longer than what a form can be. */
async function textOf(response: Response): Promise<string | null> {
  if (Number(response.headers.get('content-length') ?? 0) > MAX_BYTES) return null;
  const reader = response.body?.getReader();
  if (!reader) return '';
  const pieces: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > MAX_BYTES) {
      await reader.cancel().catch(() => undefined);
      return null;
    }
    pieces.push(value);
  }
  return Buffer.concat(pieces).toString('utf8');
}

/** The questions of a public Google form, and its whole address: a short one does not pass on what a form is filled with. */
export async function importGoogleForm(
  address: string,
  fetchFn: FetchLike = importFetch,
): Promise<{ url: string; fields: ReadField[] } | ImportProblem> {
  let url = googleFormAddress(address);
  if (!url) return 'address';
  try {
    for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
      const response = await fetchFn(url, { headers: { Accept: 'text/html' } });
      if (response.status >= 300 && response.status < 400) {
        const target = new URL(response.headers.get('location') ?? '', url);
        if (target.hostname === 'accounts.google.com') return 'private';
        if (target.pathname.endsWith('/closedform')) return 'closed';
        const next = googleFormAddress(target.href);
        // a short address leads to the form; the form leads nowhere
        if (!next || next === url) return 'format';
        url = next;
        continue;
      }
      if (response.status === 401 || response.status === 403) return 'private';
      if (response.status === 404 || response.status === 410) return 'address';
      if (!response.ok) return 'unreachable';
      const html = await textOf(response);
      if (html === null) return 'tooBig';
      const fields = readGoogleForm(html);
      return Array.isArray(fields) ? { url, fields } : fields;
    }
    return 'format';
  } catch {
    return 'unreachable';
  }
}

/** A token of Airtable: letters, digits and dots, so that it is a header and nothing else. */
const TOKEN = /^pat[A-Za-z0-9.]{10,200}$/;

/** The tables of an Airtable base, asked to its official API with a token that is used here once: never kept, logged nor answered back. */
export async function importAirtable(
  address: string,
  token: string,
  fetchFn: FetchLike = importFetch,
): Promise<ReadTable[] | ImportProblem> {
  const base = airtableBaseOf(address);
  if (!base) return 'address';
  if (!TOKEN.test(token.trim())) return 'token';
  try {
    const response = await fetchFn(
      `https://api.airtable.com/v0/meta/bases/${encodeURIComponent(base)}/tables`,
      {
        headers: { Authorization: `Bearer ${token.trim()}`, Accept: 'application/json' },
      },
    );
    if (response.status === 401 || response.status === 403) return 'token';
    if (response.status === 404) return 'address';
    if (!response.ok) return 'unreachable';
    const text = await textOf(response);
    if (text === null) return 'tooBig';
    try {
      return readAirtable(JSON.parse(text));
    } catch {
      return 'format';
    }
  } catch {
    return 'unreachable';
  }
}
