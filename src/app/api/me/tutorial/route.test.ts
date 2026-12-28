// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Session } from 'next-auth';
import { memberWith, sessionFor } from '@/test/session-fixtures';

vi.mock('@/lib/auth', () => ({ auth: vi.fn() }));
const update = vi.hoisted(() => vi.fn());
vi.mock('@/lib/prisma', () => ({ prisma: { user: { update } } }));
vi.mock('@/config', async (importOriginal) => {
  const { getConfig, ...rest } = await importOriginal<typeof import('@/config')>();
  return { ...rest, getConfig: () => ({ ...getConfig(), modules: { enabled: ['events'] } }) };
});

const { auth } = await import('@/lib/auth');
const { POST } = await import('./route');

const as = (session: Session | null) =>
  vi.mocked(auth as () => Promise<Session | null>).mockResolvedValue(session);
const send = (body: unknown, headers: Record<string, string> = {}) =>
  POST(
    new Request('http://localhost:3000/api/me/tutorial', {
      method: 'POST',
      headers: { host: 'localhost:3000', ...headers },
      body: typeof body === 'string' ? body : JSON.stringify(body),
    }),
  );

beforeEach(() => vi.clearAllMocks());

describe('where one stands in the tutorial', () => {
  it('is written in the account of the session, three columns and no more, and says where to go', async () => {
    const session = memberWith(['events.propose']);
    as(session);
    const response = await send({ state: 'ACTIVE', step: 2 });
    expect(await response.json()).toEqual({ href: '/tutorial/event' });
    expect(update).toHaveBeenCalledExactlyOnceWith({
      where: { id: session.user.id },
      data: { tutorialState: 'ACTIVE', tutorialStep: 2, tutorialTrack: 'proposer' },
      select: { id: true },
    });
  });

  it('is taken up where it was left when no step is given, and from the start once it is done', async () => {
    const session = memberWith(['events.propose']);
    session.user.tutorial = { state: 'LATER', step: 4, track: 'proposer' };
    as(session);
    expect(await (await send({ state: 'ACTIVE' })).json()).toEqual({ href: '/tutorial/sent' });
    session.user.tutorial = { state: 'DONE', step: 4, track: 'proposer' };
    expect(await (await send({ state: 'ACTIVE' })).json()).toEqual({ href: '/dashboard' });
  });

  it.each([
    ['a state that does not exist', { state: 'WON', step: 0 }],
    ['going back to never asked', { state: 'NEW', step: 0 }],
    ['a step outside the track', { state: 'ACTIVE', step: 40 }],
    ['a step that is not one', { state: 'ACTIVE', step: 1.5 }],
    ['the account of somebody else', { state: 'DONE', step: 0, login: 'bob' }],
    ['what is not JSON', '{'],
  ])('refuses %s', async (_what, body) => {
    as(sessionFor('OWNER'));
    expect((await send(body)).status).toBe(400);
    expect(update).not.toHaveBeenCalled();
  });

  it('refuses a visitor, an account that waits, another site and a long body', async () => {
    as(null);
    expect((await send({ state: 'DONE', step: 0 })).status).toBe(404);
    as(sessionFor('PENDING'));
    expect((await send({ state: 'DONE', step: 0 })).status).toBe(404);
    as(sessionFor('OWNER'));
    expect(
      (await send({ state: 'DONE', step: 0 }, { origin: 'https://evil.example' })).status,
    ).toBe(403);
    expect((await send(' '.repeat(500))).status).toBe(413);
    expect(update).not.toHaveBeenCalled();
  });
});
