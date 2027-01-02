import { describe, expect, it, vi } from 'vitest';
import type { FetchLike } from '@/lib/setup/fortytwo';
import { importAirtable, importGoogleForm } from './staff-import';

/** What the server asks another site on an owner's click: only three hosts, whatever is typed, and an answer that is cut, never trusted. */

const ID = '1FAIpQLSe_abcdefghijklmnopqrstuvwxyz-0123456789';
const FORM = `https://docs.google.com/forms/d/e/${ID}/viewform`;
const PAGE = `<script>var FB_PUBLIC_LOAD_DATA_ = ${JSON.stringify([
  null,
  [null, [[1, 'Salle', null, 0, [[55, null, 1]]]]],
])};</script>`;

const answers = (...list: (Response | Error)[]) => {
  const fetchFn = vi.fn<FetchLike>(async () => {
    const next = list.shift();
    if (!next || next instanceof Error) throw next ?? new Error('nothing more');
    return next;
  });
  return { fetchFn, asked: () => fetchFn.mock.calls.map(([url]) => String(url)) };
};
const to = (location: string) => new Response(null, { status: 302, headers: { location } });

describe('a Google form', () => {
  it('is read at the address rebuilt from its identifier', async () => {
    const { fetchFn, asked } = answers(new Response(PAGE));
    expect(await importGoogleForm(`${FORM}?usp=pp_url&x=1#y`, fetchFn)).toEqual({
      url: FORM,
      fields: [
        expect.objectContaining({ label: 'Salle', externalName: 'entry.55', required: true }),
      ],
    });
    expect(asked()).toEqual([FORM]);
  });

  it('is found through its short address', async () => {
    const { fetchFn, asked } = answers(to(`${FORM}?usp=send_form`), new Response(PAGE));
    expect(await importGoogleForm('https://forms.gle/AbCdE12345', fetchFn)).toMatchObject({
      url: FORM,
      fields: [expect.anything()],
    });
    expect(asked()).toEqual(['https://forms.gle/AbCdE12345', FORM]);
  });

  it.each([
    'http://docs.google.com/forms/d/e/x/viewform',
    'https://docs.google.com.evil.example/forms/d/e/1234567890123456789012/viewform',
    'https://127.0.0.1/forms/d/e/1234567890123456789012/viewform',
    'https://docs.google.com:8443/forms/d/e/1234567890123456789012/viewform',
    'https://user:pass@docs.google.com/forms/d/e/1234567890123456789012/viewform',
    'https://airtable.com/app1/shr1',
    'https://docs.google.com/forms/d/e/../../../u/0',
    '',
  ])('asks nothing for %s', async (address) => {
    const { fetchFn } = answers(new Response(PAGE));
    expect(await importGoogleForm(address, fetchFn)).toBe('address');
    expect(fetchFn).not.toHaveBeenCalled();
  });

  it.each([
    'http://169.254.169.254/latest/meta-data',
    'https://evil.example/',
    'file:///etc/passwd',
  ])('does not follow a redirection to %s', async (location) => {
    const { fetchFn, asked } = answers(to(location), new Response('secret'));
    expect(await importGoogleForm('https://forms.gle/AbCdE12345', fetchFn)).toBe('format');
    expect(asked()).toHaveLength(1);
  });

  it('does not go round in circles', async () => {
    const other = FORM.replace('1FAI', '2FAI');
    const { fetchFn } = answers(...Array.from({ length: 9 }, (_, i) => to(i % 2 ? FORM : other)));
    expect(await importGoogleForm(FORM, fetchFn)).toBe('format');
    expect(fetchFn.mock.calls.length).toBeLessThanOrEqual(4);
  });

  it.each([
    ['private', to('https://accounts.google.com/v3/signin')],
    ['private', new Response('', { status: 401 })],
    ['closed', to(FORM.replace('viewform', 'closedform'))],
    ['address', new Response('', { status: 404 })],
    ['unreachable', new Response('', { status: 500 })],
    ['unreachable', new Error('timeout')],
    ['format', new Response('<html>')],
    ['tooBig', new Response('x'.repeat(2_000_001))],
    ['tooBig', new Response('x', { headers: { 'content-length': '99999999' } })],
  ])('says %s', async (problem, answer) => {
    expect(await importGoogleForm(FORM, answers(answer).fetchFn)).toBe(problem);
  });
});

describe('an Airtable base', () => {
  const BASE = 'appABCDEFGHIJKLMN';
  const TOKEN = 'patAbCdEfGhIjKlMn.0123456789abcdef';
  const TABLES = {
    tables: [{ name: 'Events', fields: [{ name: 'Nom', type: 'singleLineText' }] }],
  };

  it('is asked to the official API alone, with the token in the header and nowhere else', async () => {
    const { fetchFn, asked } = answers(Response.json(TABLES));
    const read = await importAirtable(`https://airtable.com/${BASE}/shrX`, ` ${TOKEN} `, fetchFn);
    expect(read).toMatchObject([{ name: 'Events', fields: [{ label: 'Nom' }] }]);
    expect(asked()).toEqual([`https://api.airtable.com/v0/meta/bases/${BASE}/tables`]);
    expect(fetchFn.mock.calls[0]![1]?.headers).toMatchObject({ Authorization: `Bearer ${TOKEN}` });
    expect(JSON.stringify(read)).not.toContain(TOKEN);
  });

  it.each([
    ['address', 'https://airtable.com/shrOnlyTheForm', TOKEN],
    ['token', BASE, ''],
    ['token', BASE, 'not a token'],
    ['token', BASE, `${TOKEN}\r\nX-Other: 1`],
  ])('asks nothing when the %s is wrong', async (problem, address, token) => {
    const { fetchFn } = answers(Response.json(TABLES));
    expect(await importAirtable(address, token, fetchFn)).toBe(problem);
    expect(fetchFn).not.toHaveBeenCalled();
  });

  it.each([
    ['token', new Response('', { status: 403 })],
    ['address', new Response('', { status: 404 })],
    ['unreachable', new Response('', { status: 503 })],
    ['unreachable', new Error('refused')],
    ['format', new Response('<html>')],
    ['format', Response.json({ tables: 3 })],
  ])('says %s', async (problem, answer) => {
    expect(await importAirtable(BASE, TOKEN, answers(answer).fetchFn)).toBe(problem);
  });
});
