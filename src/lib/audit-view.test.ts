import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createTranslator } from 'next-intl';
import { describe, expect, it } from 'vitest';
import en from '../../messages/en.json';
import fr from '../../messages/fr.json';
import { describeAuditEntry } from './audit-view';

/** Every action code of the source, the migrations included: a literal such as 'member.approve' next to what writes the audit log. */
function writtenCodes(): string[] {
  const files: string[] = [];
  const walk = (dir: string) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const path = join(dir, entry.name);
      if (entry.isDirectory()) {
        if (entry.name !== 'generated' && entry.name !== 'test') walk(path);
      } else if (/\.(ts|tsx|sql)$/.test(entry.name) && !/\.test\./.test(entry.name)) {
        files.push(path);
      }
    }
  };
  walk('src');
  walk('prisma/migrations');

  const codes = new Set<string>();
  for (const file of files) {
    const text = readFileSync(file, 'utf8');
    if (!/audit/i.test(text)) continue;
    // where a code is given: `action: '…'`, an argument, a member of a union or of a table of codes, a column of an INSERT
    for (const [, code] of text.matchAll(
      /(?:action: |\(access, |\(ctx, |\| |^ {2,}\w+: |^ {2,})'([a-z_]+(?:\.[a-z_]+){1,2})'/gm,
    )) {
      if (code) codes.add(code);
    }
  }
  return [...codes].sort();
}

const wordsOf = (locale: 'fr' | 'en') => {
  const messages = locale === 'fr' ? fr : en;
  const t = createTranslator({ locale, messages, namespace: 'auditLog' });
  const templates = createTranslator({ locale, messages, namespace: 'templates' });
  const read = (translate: { has: (key: never) => boolean }, key: string) =>
    translate.has(key as never)
      ? String((translate as never as (k: string) => string)(key))
      : undefined;
  return {
    platform: t('system'),
    action: (code: string) => read(t, `actions.${code}`),
    notification: (type: string) => read(templates, `types.${type}.name`),
    channel: (channel: string) => read(templates, `channels.${channel}`),
  };
};

const entry = (
  action: string,
  targetType: string,
  targetLabel: string | null,
  actorLogin = 'paula',
) => ({
  action,
  targetType,
  targetLabel,
  actorLogin,
});

describe('the words of the history', () => {
  const codes = writtenCodes();

  it('finds the codes in the source (a search that finds nothing would hold nothing)', () => {
    expect(codes.length).toBeGreaterThanOrEqual(45);
    for (const code of [
      'member.approve',
      'event.withdraw',
      'settings.owner.sync',
      'role.migrate',
      'calendar_feed.enable',
      'intra.refuse',
      'profile.mention_ids',
      'backup.run',
    ])
      expect(codes).toContain(code);
  });

  it.each(codes)('says %s in both languages', (code) => {
    for (const locale of ['fr', 'en'] as const) {
      const said = wordsOf(locale).action(code);
      expect(said, `auditLog.actions.${code} (${locale})`).toBeDefined();
      expect(said).not.toContain('_');
      expect(said).toMatch(locale === 'fr' ? /^A / : /^[A-Z][a-z]+ /);
    }
  });

  it('keeps no sentence for an action that no longer exists', () => {
    const keys = (node: object, path = ''): string[] =>
      Object.entries(node).flatMap(([key, value]) =>
        typeof value === 'string' ? [`${path}${key}`] : keys(value as object, `${path}${key}.`),
      );
    expect(keys(fr.auditLog.actions).sort()).toEqual(codes);
    expect(keys(en.auditLog.actions).sort()).toEqual(codes);
  });
});

describe('a line of the history', () => {
  const words = wordsOf('fr');

  it('says who did what to whom', () => {
    expect(describeAuditEntry(entry('member.approve', 'User', 'dupont'), words)).toEqual({
      actor: 'paula',
      action: "A approuvé une demande d'accès",
      target: 'dupont',
    });
  });

  it('names the platform for what an update did, not a "system" nobody knows', () => {
    expect(
      describeAuditEntry(entry('role.migrate', 'Role', 'Migration', 'system'), words).actor,
    ).toBe('La plateforme');
  });

  it('names a notification as the pages do, with its channel when it has one', () => {
    const target = (label: string) =>
      describeAuditEntry(
        entry('notification_template.update', 'NotificationTemplate', label),
        words,
      ).target;
    expect(target('eventConfirmed · all')).toBe('Événement confirmé');
    expect(target('eventConfirmed · discord')).toBe('Événement confirmé (Discord)');
    expect(target('goneType · all')).toBe('goneType · all');
  });

  it('says nothing where the label is only a word of the code', () => {
    expect(
      describeAuditEntry(entry('notification_style.update', 'NotificationStyle', 'style'), words)
        .target,
    ).toBeNull();
    expect(
      describeAuditEntry(entry('settings.logo.update', 'Settings', null), words).target,
    ).toBeNull();
    // an event named "all · discord" is an event
    expect(
      describeAuditEntry(entry('event.create', 'Event', 'eventConfirmed · all'), words).target,
    ).toBe('eventConfirmed · all');
  });

  it('shows the code of an action it does not know: a line is never hidden', () => {
    expect(describeAuditEntry(entry('future.thing', 'Event', 'Gala'), words)).toEqual({
      actor: 'paula',
      action: null,
      target: 'Gala',
    });
  });
});
