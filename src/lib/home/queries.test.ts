import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  bde: { logoPath: '/logo.svg', accentColor: '#2f5bea' },
  settings: {} as Record<string, string | undefined>,
}));
vi.mock('@/config', () => ({ getConfig: () => ({ bde: mocks.bde }) }));
vi.mock('@/lib/settings/runtime', () => ({ setting: (key: string) => mocks.settings[key] }));
vi.mock('@/lib/prisma', () => ({
  prisma: {
    role: { findFirst: vi.fn(async () => null) },
    user: { findFirst: vi.fn(async () => null), findMany: vi.fn() },
    event: { findFirst: vi.fn(async () => null) },
  },
}));

const { prisma } = await import('@/lib/prisma');
const { firstAccessRequests, hasLinkedChannel, ownerFacts } = await import('./queries');

beforeEach(() => {
  vi.clearAllMocks();
  mocks.bde = { logoPath: '/logo.svg', accentColor: '#2f5bea' };
  mocks.settings = {};
});

describe('how far an owner is', () => {
  it('is nowhere on a platform that was just installed: its own roles, logo and colour are not a choice', async () => {
    expect(await ownerFacts(true)).toEqual({
      hasIdentity: false,
      hasRole: false,
      hasMember: false,
      hasChannel: false,
      hasEvent: false,
    });
    expect(vi.mocked(prisma.role.findFirst).mock.calls[0]?.[0]?.where).toEqual({
      id: { notIn: ['role-admin', 'role-member'] },
    });
  });

  it('follows a logo or a colour, and does not ask for an event while the events are off', async () => {
    mocks.bde.accentColor = '#E4572E';
    expect((await ownerFacts(false)).hasIdentity).toBe(true);
    expect((await ownerFacts(false)).hasEvent).toBeNull();
    expect(prisma.event.findFirst).not.toHaveBeenCalled();
    mocks.bde = { logoPath: '/api/logo?v=0123456789abcdef', accentColor: '#2F5BEA' };
    expect((await ownerFacts(false)).hasIdentity).toBe(true);
  });

  it.each(['DISCORD_WEBHOOK_URL', 'SLACK_WEBHOOK_URL', 'SMTP_HOST'])(
    'has a channel with %s alone',
    (key) => {
      expect(hasLinkedChannel()).toBe(false);
      mocks.settings[key] = 'x';
      expect(hasLinkedChannel()).toBe(true);
    },
  );
});

it('names the first people who ask for access, the oldest request first, and no more than asked', async () => {
  vi.mocked(prisma.user.findMany).mockResolvedValue([{ fullName: 'Priya' }] as never);
  expect(await firstAccessRequests(2)).toEqual(['Priya']);
  expect(vi.mocked(prisma.user.findMany).mock.calls[0]?.[0]).toMatchObject({
    where: { status: 'PENDING' },
    orderBy: { createdAt: 'asc' },
    take: 2,
  });
});
