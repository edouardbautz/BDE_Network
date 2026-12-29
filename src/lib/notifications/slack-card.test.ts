import { notificationsConfig } from '@/test/notifications';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/config', () => ({ getConfig: vi.fn() }));

const { getConfig } = await import('@/config');
const { withSlackBlocks } = await import('./slack-card');

type Channel = 'email' | 'discord' | 'slack' | 'none';

function useChannel(channel: Channel) {
  vi.mocked(getConfig).mockReturnValue({
    bde: { name: 'BDE Nice', logoPath: '/logo.svg' },
    notifications: notificationsConfig({ eventConfirmed: channel, eventReminder: 'slack' }),
  } as unknown as ReturnType<typeof getConfig>);
}

const message = { subject: 'Sujet', body: 'Corps' };
const card = { fallback: 'Résumé', color: '#db2777', blocks: [] };

beforeEach(() => {
  vi.clearAllMocks();
});

describe('withSlackBlocks', () => {
  it('adds the card, built with the name of the BDE and no logo, when the channel is Slack, keeping the plain text', async () => {
    useChannel('slack');
    const build = vi.fn(() => card);

    await expect(withSlackBlocks('eventConfirmed', message, build)).resolves.toEqual({
      subject: 'Sujet',
      body: 'Corps',
      slack: card,
    });
    expect(build).toHaveBeenCalledWith({ name: 'BDE Nice' });
  });

  it.each(['email', 'discord', 'none'] as const)(
    'builds nothing when the channel is %s',
    async (channel) => {
      useChannel(channel);
      const build = vi.fn(() => card);

      await expect(withSlackBlocks('eventConfirmed', message, build)).resolves.toBe(message);
      expect(build).not.toHaveBeenCalled();
    },
  );

  it('reads the channel of the event it is given, not another', async () => {
    useChannel('discord'); // eventConfirmed on Discord, eventReminder on Slack

    expect((await withSlackBlocks('eventReminder', message, () => card)).slack).toBeDefined();
    expect((await withSlackBlocks('eventConfirmed', message, () => card)).slack).toBeUndefined();
  });
});
