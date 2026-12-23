import { describe, expect, it, vi } from 'vitest';
import en from '../../../../messages/en.json';
import fr from '../../../../messages/fr.json';

vi.mock('@/config', () => ({
  getConfig: () => ({
    bde: {
      name: 'BDE Nice',
      defaultLocale: 'en',
      timezone: 'Europe/Paris',
      accentColor: '#2F5BEA',
    },
  }),
}));
const findUnique = vi.fn();
vi.mock('@/lib/prisma', () => ({ prisma: { notificationStyle: { findUnique } } }));

import { channelsOfType, ITEMS, VARIABLES } from './catalog';
import { GROUPS_OF } from './mention-groups';
import { mentionsIn } from './mentions';
import { validateTemplate } from './schema';
import { CONCERNED, styleLayer, TONES, validateStyle, type NotificationStyle } from './style';
import type { TemplateType } from './types';
import { variablesIn } from './text';

const { layerFor, loadStyle, withStyle } = await import('./style-store');
const TYPES = Object.keys(ITEMS) as TemplateType[];
const context = { accent: '#2F5BEA' };

describe('what a style may hold', () => {
  it('accepts every choice of the page, cleaned', () => {
    expect(
      validateStyle({
        tone: 'fun',
        color: '#E4572E',
        emoji: '🌴',
        signature: ' Le {bde} ',
        mention: true,
      }),
    ).toEqual({
      ok: true,
      value: { tone: 'fun', color: '#e4572e', emoji: '🌴', signature: 'Le {bde}', mention: true },
    });
    expect(validateStyle({}).ok).toBe(true);
    for (const color of ['bde', 'category']) expect(validateStyle({ color }).ok).toBe(true);
    for (const emoji of ['each', 'none']) expect(validateStyle({ emoji }).ok).toBe(true);
  });

  it.each([
    [{ tone: 'loud' }, 'tone', 'invalid'],
    [{ color: 'red' }, 'color', 'badColor'],
    [{ emoji: '🌴🌴' }, 'emoji', 'notAnEmoji'],
    [{ emoji: '' }, 'emoji', 'notAnEmoji'],
    [{ signature: ' ' }, 'signature', 'required'],
    [{ signature: 'x'.repeat(2000) }, 'signature', 'tooLong'],
    [{ signature: 'by {title}' }, 'signature', 'unknownVariable'],
    [{ signature: '{@everyone}' }, 'signature', 'mentionNotAllowed'],
    [{ mention: 'yes' }, 'mention', 'invalid'],
    [{ other: 1 }, '', 'invalid'],
  ])('refuses %j', (style, path, code) => {
    const result = validateStyle(style);
    expect(result.ok ? [] : result.issues).toContainEqual({ path, code });
  });
});

describe('what a style says for a notification', () => {
  it('is nothing when nothing was chosen, or only what the platform does', () => {
    const own: NotificationStyle = {
      tone: 'detailed',
      color: 'category',
      emoji: 'each',
      mention: false,
    };
    for (const type of TYPES) {
      expect(styleLayer(type, 'discord', {}, context)).toBeUndefined();
      expect(styleLayer(type, 'discord', own, context)).toBeUndefined();
    }
  });

  it('is a valid template for every notification, channel and tone, in both languages', () => {
    for (const messages of [fr, en]) {
      const words = Object.values(messages.templates.style.words);
      for (const type of TYPES) {
        for (const channel of channelsOfType(type)) {
          for (const tone of TONES) {
            const style: NotificationStyle = {
              tone,
              color: 'bde',
              emoji: '🌴',
              signature: '{bde}',
              mention: true,
            };
            const layer = styleLayer(type, channel, style, { ...context, words: words[0] });
            expect(validateTemplate(type, channel, layer)).toMatchObject({ ok: true });
          }
        }
      }
    }
  });

  it('keeps what a message is for, whatever the tone', () => {
    for (const tone of ['sober', 'fun'] as const) {
      const ids = (type: TemplateType) =>
        styleLayer(type, 'discord', { tone }, context)!.items!.list.map((item) => item.id);
      expect(ids('eventRefused')).toContain('reason');
      expect(ids('intraRequested')).toContain('intraFields');
      expect(ids('intraChanged')).toContain('changes');
      expect(ids('backupFailed')).toEqual(['summary', 'failure', 'lastBackup']);
      expect(ids('memberPending')).toContain('summary');
    }
  });

  it('says what, when and where and nothing else when sober', () => {
    expect(styleLayer('eventConfirmed', 'discord', { tone: 'sober' }, context)).toEqual({
      items: {
        order: 'native',
        list: [
          { id: 'when', enabled: true, emoji: '' },
          { id: 'where', enabled: true, emoji: '' },
        ],
      },
    });
  });

  it('mentions the people each message concerns, only where a mention is read and among the groups offered', () => {
    for (const [type, above] of Object.entries(CONCERNED) as Array<[TemplateType, string]>) {
      expect(GROUPS_OF[type]).toContain(mentionsIn(above)[0]!.kind);
      expect(styleLayer(type, 'slack', { mention: true }, context)).toEqual({ above });
      expect(styleLayer(type, 'email', { mention: true }, context)).toBeUndefined();
    }
    expect(styleLayer('memberRemoved', 'discord', { mention: true }, context)).toBeUndefined();
  });
});

describe('the style as it is stored', () => {
  it('is none without a row, and none when the row is not a style any more', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    findUnique.mockResolvedValueOnce(null);
    expect(await loadStyle()).toEqual({});
    findUnique.mockResolvedValueOnce({ content: { color: 'nope' } });
    expect(await loadStyle()).toEqual({});
    expect(error).toHaveBeenCalledOnce();
  });

  it('lies under what a notification says of its own', async () => {
    findUnique.mockResolvedValue({ content: { color: 'bde', signature: 'Us' } });
    expect(await withStyle('eventReminder', 'discord', { color: '#000000' })).toEqual({
      color: '#000000',
      footer: 'Us',
    });
  });

  it('has a warm sentence with variables the notification has, and none for bad news', async () => {
    for (const messages of [fr, en]) {
      const words = messages.templates.style.words as Record<string, string>;
      for (const [key, text] of Object.entries(words)) {
        const type = key.replace('Email', '') as TemplateType;
        for (const id of variablesIn(text)) expect(VARIABLES[type]).toContain(id);
      }
    }
    const fun = { tone: 'fun' } as const;
    expect((await layerFor('eventReminder', 'discord', fun))?.intro).toBe(
      en.templates.style.words.eventReminder,
    );
    expect((await layerFor('memberApproved', 'email', fun))?.intro).toBe(
      en.templates.style.words.memberApprovedEmail,
    );
    for (const type of ['eventRefused', 'memberRemoved', 'backupFailed', 'intraRefused'] as const) {
      expect((await layerFor(type, 'discord', fun))?.intro).toBeUndefined();
    }
  });
});
