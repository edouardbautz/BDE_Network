import { notificationsConfig } from '@/test/notifications';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/config', () => ({ getConfig: vi.fn() }));
vi.mock('@/lib/branding/message-logo', () => ({ mailLogo: vi.fn() }));

const { getConfig } = await import('@/config');
const { mailLogo } = await import('@/lib/branding/message-logo');
const { signedEmail, withEmailContent } = await import('./email-card');

type Channel = 'email' | 'discord' | 'slack' | 'none';

function useChannel(channel: Channel) {
  vi.mocked(getConfig).mockReturnValue({
    bde: { name: 'BDE Nice', logoPath: '/logo.svg' },
    notifications: notificationsConfig({ eventConfirmed: channel, eventReminder: 'email' }),
  } as unknown as ReturnType<typeof getConfig>);
}

const message = { subject: 'Sujet', body: 'Corps' };
const content = { html: '<p>x</p>', text: 'x' };
const logo = { filename: 'logo.png', contentType: 'image/png', bytes: Buffer.from('logo') };

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(mailLogo).mockResolvedValue(logo);
});

describe('signedEmail', () => {
  it('is drawn with the logo it carries, not with an address', async () => {
    useChannel('email');
    const build = vi.fn(() => content);
    await expect(signedEmail(build)).resolves.toEqual({ ...content, logo });
    expect(build).toHaveBeenCalledWith({ name: 'BDE Nice', logoUrl: 'cid:bde-logo' });
  });

  it('has the name alone when there is no logo to show', async () => {
    useChannel('email');
    vi.mocked(mailLogo).mockResolvedValue(undefined);
    const build = vi.fn(() => content);
    await expect(signedEmail(build)).resolves.toEqual(content);
    expect(build).toHaveBeenCalledWith({ name: 'BDE Nice' });
  });
});

describe('withEmailContent', () => {
  it('adds the e-mail, built with the brand, when the channel is e-mail, keeping the plain text', async () => {
    useChannel('email');
    const build = vi.fn(() => content);

    await expect(withEmailContent('eventConfirmed', message, build)).resolves.toEqual({
      subject: 'Sujet',
      body: 'Corps',
      email: { ...content, logo },
    });
    expect(build).toHaveBeenCalledWith({
      name: 'BDE Nice',
      logoUrl: 'cid:bde-logo',
    });
  });

  it.each(['discord', 'slack', 'none'] as const)(
    'builds nothing, and reads no logo, when the channel is %s',
    async (channel) => {
      useChannel(channel);
      const build = vi.fn(() => content);

      await expect(withEmailContent('eventConfirmed', message, build)).resolves.toBe(message);
      expect(build).not.toHaveBeenCalled();
      expect(mailLogo).not.toHaveBeenCalled();
    },
  );

  it('reads the channel of the event it is given, not another', async () => {
    useChannel('discord'); // eventConfirmed on Discord, eventReminder on e-mail

    expect((await withEmailContent('eventReminder', message, () => content)).email).toBeDefined();
    expect(
      (await withEmailContent('eventConfirmed', message, () => content)).email,
    ).toBeUndefined();
  });
});
