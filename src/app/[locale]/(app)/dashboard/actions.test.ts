import { beforeEach, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ session: vi.fn(), update: vi.fn() }));
vi.mock('next-intl/server', () => ({ getLocale: async () => 'fr' }));
vi.mock('@/i18n/navigation', () => ({
  getPathname: ({ href, locale }: { href: string; locale: string }) => `/${locale}${href}`,
}));
vi.mock('@/lib/auth/session', () => ({ getEffectiveSession: mocks.session }));
vi.mock('@/lib/prisma', () => ({ prisma: { user: { update: mocks.update } } }));

const { hideHomeSteps } = await import('./actions');

beforeEach(() => vi.clearAllMocks());

it('hides the first steps of the account that asks, and loads the home page again', async () => {
  mocks.session.mockResolvedValue({ user: { id: 'u1', status: 'MEMBER' } });
  expect(await hideHomeSteps()).toEqual({ href: '/fr/dashboard' });
  expect(mocks.update).toHaveBeenCalledWith({
    where: { id: 'u1' },
    data: { homeStepsHidden: true },
  });
});

it.each([
  ['nobody', null],
  ['an account that waits', { user: { id: 'u1', status: 'PENDING' } }],
  ['a session with no id', { user: { status: 'MEMBER' } }],
])('refuses %s and writes nothing', async (_who, session) => {
  mocks.session.mockResolvedValue(session);
  await expect(hideHomeSteps()).rejects.toThrow('Forbidden');
  expect(mocks.update).not.toHaveBeenCalled();
});
