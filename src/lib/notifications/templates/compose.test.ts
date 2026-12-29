import { describe, expect, it } from 'vitest';
import { composeDrafts, testMentions } from './compose';
import { directoryKey, type MentionDirectory, type MentionToken } from './mentions';

const DIRECTORY: MentionDirectory = {
  [directoryKey('discord', 'bureau')]: {
    platform: 'discord',
    kind: 'role',
    label: 'Le Bureau',
    externalId: '123456789012345678',
  },
  [directoryKey('slack', 'paula')]: {
    platform: 'slack',
    kind: 'user',
    label: 'Paula',
    externalId: 'U01ABCDE2F3',
  },
};

describe('the drafts on screen, as the template a channel would be sent with', () => {
  it('is no template when there are no drafts', () => {
    expect(composeDrafts('eventConfirmed', 'discord', {}, DIRECTORY)).toEqual({
      ok: true,
      template: undefined,
    });
    expect(composeDrafts('eventConfirmed', 'discord', { all: null, own: null }, DIRECTORY)).toEqual(
      { ok: true, template: undefined },
    );
  });

  it('puts the channel’s own draft over the one for all channels, field by field', () => {
    const composed = composeDrafts(
      'eventConfirmed',
      'discord',
      { all: { title: 'Commun', eyebrow: 'Tous' }, own: { title: 'Propre' } },
      DIRECTORY,
    );
    expect(composed).toEqual({ ok: true, template: { title: 'Propre', eyebrow: 'Tous' } });
  });

  it('ignores the draft for all channels on a channel it does not reach', () => {
    const composed = composeDrafts(
      'memberApproved',
      'email',
      { all: { title: 'Commun' }, own: { footer: 'Mien' } },
      DIRECTORY,
    );
    expect(composed).toEqual({ ok: true, template: { footer: 'Mien' } });
  });

  it('checks each draft as it would be saved, and says which one is wrong', () => {
    const composed = composeDrafts(
      'eventConfirmed',
      'discord',
      { all: { title: '{nothing}' }, own: { footer: 'x'.repeat(500) } },
      DIRECTORY,
    );
    expect(composed.ok).toBe(false);
    if (composed.ok) return;
    expect(composed.issues.map((issue) => [issue.scope, issue.path, issue.code])).toEqual([
      ['all', 'title', 'unknownVariable'],
      ['discord', 'footer', 'tooLong'],
    ]);
  });

  it('refuses a mention nobody knows, and one the channel does not have', () => {
    const composed = composeDrafts(
      'eventConfirmed',
      'discord',
      { all: { above: '{@role:nobody}' }, own: { above: '{@channel}' } },
      DIRECTORY,
    );
    expect(composed.ok).toBe(false);
  });
});

const words = ({ kind }: MentionToken, name: string) => `<${kind}${name && ` ${name}`}>`;
const withId = { words, hasId: true };
const withoutId = { words, hasId: false };

describe('the mentions of a test message', () => {
  it('are the person who asks, and say whom the message will really mention', () => {
    expect(testMentions('Allô {@role:bureau}, {title}', DIRECTORY, 'discord', withId)).toEqual({
      above: 'Allô {@user:tester}, {title}',
      real: ['<role Le Bureau>'],
    });
    expect(testMentions('{@channel} et {@user:paula}', DIRECTORY, 'slack', withId)).toEqual({
      above: '{@user:tester} et {@user:tester}',
      real: ['<channel>', '<user Paula>'],
    });
  });

  it('are written once when they stand side by side', () => {
    expect(testMentions('{@assignees}, {@owners} !', DIRECTORY, 'discord', withId)).toEqual({
      above: '{@user:tester} !',
      real: ['<assignees>', '<owners>'],
    });
  });

  it('are words, without an "@", when that person gave no id, and nothing when they stand alone', () => {
    expect(testMentions('Allô {@everyone} !', DIRECTORY, 'discord', withoutId)).toEqual({
      above: 'Allô (<everyone>) !',
      real: ['<everyone>'],
    });
    expect(testMentions('{@validators}', DIRECTORY, 'discord', withoutId)).toEqual({
      above: '',
      real: ['<validators>'],
    });
  });

  it('leave out what the platform does not know, as the real message does', () => {
    for (const source of ['{@role:inconnu}', '{@channel}', '{@user:paula}']) {
      expect(testMentions(source, DIRECTORY, 'discord', withId)).toEqual({ above: '', real: [] });
    }
  });

  it('leave variables and everything else alone', () => {
    const source = '{title} à {place} {{x}}';
    expect(testMentions(source, DIRECTORY, 'discord', withId)).toEqual({ above: source, real: [] });
  });
});
