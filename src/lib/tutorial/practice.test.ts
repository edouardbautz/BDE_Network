// @vitest-environment node
import { globSync, readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Session } from 'next-auth';
import { filesReached, routeFiles } from '@/i18n/client-graph';
import { sessionFor } from '@/test/session-fixtures';

/** The training mode leaves nothing behind: a write that comes from a training page is a visitor's, and those pages have nothing to write with. */

const sent = vi.hoisted(() => ({ headers: new Headers() as Headers | null }));
vi.mock('next/headers', () => ({
  headers: async () => {
    if (!sent.headers) throw new Error('`headers` was called outside a request scope');
    return sent.headers;
  },
}));
vi.mock('@/lib/auth', () => ({ auth: vi.fn() }));
vi.mock('@/lib/prisma', () => ({ prisma: {} }));

const { auth } = await import('@/lib/auth');
const { getEffectiveSession } = await import('@/lib/auth/session');
const { isPracticeWrite, PRACTICE_HEADER } = await import('./practice');

beforeEach(() => {
  sent.headers = new Headers();
  vi.mocked(auth as () => Promise<Session | null>)
    .mockReset()
    .mockResolvedValue(sessionFor('OWNER'));
});

describe('a request from a training page', () => {
  it.each([
    ['POST', '/fr/tutorial/event', true],
    ['POST', '/en/tutorial/role', true],
    ['PUT', '/en/tutorial', true],
    ['GET', '/fr/tutorial/event', false],
    ['HEAD', '/fr/tutorial/event', false],
    ['POST', '/fr/events/new', false],
    ['POST', '/fr/tutorials', false],
    ['POST', '/api/me/tutorial', false],
  ])('%s %s is marked: %s', (method, path, marked) => {
    expect(isPracticeWrite(method, path)).toBe(marked);
  });

  it('is nobody’s, even with the cookie of an owner, and the account is not looked up', async () => {
    sent.headers!.set(PRACTICE_HEADER, '1');
    expect(await getEffectiveSession()).toBeNull();
    expect(auth).not.toHaveBeenCalled();
  });

  it('control: without the mark, and with no request at all, it is the owner’s', async () => {
    expect((await getEffectiveSession())?.user.status).toBe('OWNER');
    sent.headers = null;
    expect((await getEffectiveSession())?.user.status).toBe('OWNER');
  });
});

describe('the code of the training pages', () => {
  const pages = routeFiles(/^page\.tsx$/).filter((file) => /[\\/]tutorial[\\/]/.test(file));
  const reached = (from: readonly string[]) =>
    [...filesReached(from)].map((file) => file.replaceAll('\\', '/'));
  const isAction = (file: string) => /^\s*['"]use server['"]/.test(readFileSync(file, 'utf8'));

  it('reaches no server action, and no sender of a notification', () => {
    expect(pages).toHaveLength(7);
    const files = reached(pages);
    expect(files.length).toBeGreaterThan(50);
    expect(files.filter(isAction)).toEqual([]);
    for (const file of files)
      expect(readFileSync(file, 'utf8')).not.toMatch(/^\s+['"]use server['"]/m);
    // (the pages read what is linked; the components, which hold the buttons, reach nothing that sends)
    const components = globSync('src/components/tutorial/*.tsx').filter(
      (file) => !/\.test\./.test(file) && /^['"]use client/.test(readFileSync(file, 'utf8')),
    );
    expect(components.length).toBeGreaterThan(5);
    expect(
      reached(components).filter((file) =>
        /lib\/(prisma|audit-log|notifications\/(deliver|sender|rooms)|events\/.*notifications)\.ts/.test(
          file,
        ),
      ),
    ).toEqual([]);
  });

  it('control: the real page of the form does reach one', () => {
    const real = routeFiles(/^page\.tsx$/).filter((file) => /events[\\/]new[\\/]page/.test(file));
    expect(reached(real).filter(isAction).length).toBeGreaterThan(0);
  });
});
