'use server';

import { revalidatePath } from 'next/cache';
import { getLocale } from 'next-intl/server';
import { z } from 'zod';
import type { ActionTarget } from '@/lib/action-target';
import { getPathname } from '@/i18n/navigation';
import { requireTemplateEditor } from '@/lib/notifications/templates/access';
import type { Notice } from '@/lib/notifications/templates/notice';
import { ITEMS } from '@/lib/notifications/templates/catalog';
import { composeDrafts } from '@/lib/notifications/templates/compose';
import { renderPreview, type Preview } from '@/lib/notifications/templates/preview';
import {
  TEMPLATE_SCOPES,
  type TemplateIssue,
  type TemplateScope,
} from '@/lib/notifications/templates/schema';
import * as service from '@/lib/notifications/templates/service';
import { loadMentions, loadTemplates } from '@/lib/notifications/templates/store';
import { withStyle } from '@/lib/notifications/templates/style-store';
import {
  previewOptions,
  sendTemplateTest,
  type TestOutcome,
} from '@/lib/notifications/templates/test-send';
import { TEMPLATE_CHANNELS, type TemplateType } from '@/lib/notifications/templates/types';
import * as styleService from '@/lib/notifications/templates/style-service';
import { validateStyle } from '@/lib/notifications/templates/style';
import { isSettingsEditable } from '@/lib/settings/access';
import { updateSettings } from '@/lib/settings/update';
import { prisma } from '@/lib/prisma';

/**
 * The server side of the page where the notifications are customised. Every action is an entry point of its own: it checks that the
 * account behind the request holds the permission (and throws `Forbidden` otherwise: a crafted request, not a case the page offers),
 * reads its input again with Zod, and leaves the rules, the transaction and the audit entry to the service. What can happen to
 * somebody who did nothing wrong (somebody saved first, a name still in use) is a code the page says in words, never a throw.
 */

const TYPES = Object.keys(ITEMS) as [TemplateType, ...TemplateType[]];
const type = z.enum(TYPES);
const scope = z.enum(TEMPLATE_SCOPES);
const channel = z.enum(TEMPLATE_CHANNELS);
const version = z.number().int().min(0).max(1_000_000);
const content = z.unknown();
const drafts = z.object({ all: content.optional(), own: content.optional() });

type Versions = Partial<Record<TemplateScope, number>>;

const isNothing = (value: unknown): boolean =>
  value === null || (typeof value === 'object' && Object.keys(value).length === 0);

export type Answer<T extends object = object> =
  ({ ok: true } & T) | { ok: false; code: string; issues?: TemplateIssue[]; detail?: string };

/** Where the person lands after an action that changes what the page shows: the same notification, loaded again (rule 2 of "Navigation"). */
async function reload(type: TemplateType, notice: Notice): Promise<ActionTarget> {
  return {
    href: getPathname({
      href: { pathname: '/notifications', query: { type, notice } },
      locale: await getLocale(),
    }),
  };
}

/** What the page needs from a service answer: the same shape, `undefined` fields dropped so it crosses the wire. */
function answer<T extends object>(result: service.TemplateResult<T>): Answer<T> {
  return result as Answer<T>;
}

/**
 * Saves a notification: what it says for all channels, and what a channel still says of its own. Null, or nothing left in it, is the style of
 * the BDE again. Each is one transaction with its history and its audit entry; what is saved before a refusal is said, with its version.
 */
export async function saveNotification(
  input: unknown,
): Promise<{ ok: boolean; code?: string; issues?: TemplateIssue[]; versions: Versions }> {
  const editor = await requireTemplateEditor();
  const parsed = z
    .object({
      type,
      changes: z
        .array(z.object({ scope, content, expectedVersion: version }))
        .min(1)
        .max(TEMPLATE_SCOPES.length),
    })
    .parse(input);
  const actor = { login: editor.user.login, id: editor.user.id };
  const versions = new Map<TemplateScope, number>();
  const saved = (): Versions => Object.fromEntries(versions);
  for (const change of parsed.changes) {
    const about = { type: parsed.type, scope: change.scope };
    const reset = isNothing(change.content);
    const result = reset
      ? await service.resetTemplate({ ...about, expectedVersion: change.expectedVersion }, actor)
      : await service.saveTemplate({ ...about, ...change }, actor);
    if (!result.ok) {
      const { code, issues } = result;
      return { ok: false, code, ...(issues && { issues }), versions: saved() };
    }
    versions.set(change.scope, 'version' in result ? Number(result.version) : 0);
  }
  return { ok: true, versions: saved() };
}

/**
 * Saves the page: the style of the BDE, then what goes where. Each is its own transaction with its own audit entry; what was refused is said
 * and stays on the screen, unsaved. The addresses and the passwords of the channels are not here: they are the owners' (the settings actions).
 */
export async function saveNotificationsPage(
  input: unknown,
): Promise<Answer<{ styleVersion: number }> & { styleVersion?: number }> {
  const editor = await requireTemplateEditor();
  const parsed = z
    .object({
      style: z.object({ content, expectedVersion: version }).optional(),
      matrix: z.unknown().optional(),
    })
    .refine((given) => given.style !== undefined || given.matrix !== undefined)
    .parse(input);
  const actor = { login: editor.user.login, id: editor.user.id };
  let styleVersion = 0;
  if (parsed.style) {
    const result = await styleService.saveStyle(parsed.style, actor);
    if (!result.ok) return answer(result);
    styleVersion = result.version;
  }
  if (parsed.matrix !== undefined) {
    if (!isSettingsEditable()) return { ok: false, code: 'readOnly', styleVersion };
    const result = await updateSettings(
      { section: 'notification-matrix', matrix: parsed.matrix },
      actor,
    );
    // the style is saved: the page is told its version, so that saving again is not a conflict with itself
    if (!result.ok) return { ok: false, code: result.code, styleVersion };
  }
  revalidatePath('/', 'layout');
  return { ok: true, styleVersion };
}

export async function acknowledgeConversion(): Promise<Answer> {
  await requireTemplateEditor();
  return answer(await styleService.acknowledgeConversion());
}

export async function restoreVersion(input: unknown): Promise<Answer | ActionTarget> {
  const editor = await requireTemplateEditor();
  const parsed = z.object({ type, scope, version }).parse(input);
  const result = await service.restoreVersion(parsed, {
    login: editor.user.login,
    id: editor.user.id,
  });
  return result.ok ? reload(parsed.type, 'restored') : answer(result);
}

export async function acknowledgeRevision(input: unknown): Promise<Answer | ActionTarget> {
  const editor = await requireTemplateEditor();
  const parsed = z.object({ type, scope }).parse(input);
  const result = await service.acknowledgeRevision(parsed, {
    login: editor.user.login,
    id: editor.user.id,
  });
  return result.ok ? reload(parsed.type, 'acknowledged') : answer(result);
}

export async function addMention(input: unknown) {
  const editor = await requireTemplateEditor();
  const parsed = z
    .object({
      platform: z.enum(['discord', 'slack']),
      kind: z.enum(['role', 'user', 'group']),
      key: z.string().max(80),
      label: z.string().max(200),
      externalId: z.string().max(80),
    })
    .parse(input);
  return answer(await service.addMention(parsed, { login: editor.user.login, id: editor.user.id }));
}

export async function removeMention(input: unknown) {
  const editor = await requireTemplateEditor();
  const parsed = z.object({ id: z.string().max(80) }).parse(input);
  return answer(
    await service.removeMention(parsed, { login: editor.user.login, id: editor.user.id }),
  );
}

/** The notification drawn with the example, for what is on the screen: nothing is written. */
export async function previewTemplate(input: unknown): Promise<Answer<{ preview: Preview }>> {
  await requireTemplateEditor();
  const parsed = z
    .object({
      type,
      channel,
      drafts,
      style: content.optional(),
      slots: z.boolean().default(false),
    })
    .parse(input);
  // the style on the screen, not saved yet (the page of the style); else the one that is saved
  const style = parsed.style === undefined ? undefined : validateStyle(parsed.style);
  if (style && !style.ok) return { ok: false, code: 'invalid', issues: style.issues };
  const { directory } = await loadMentions();
  const composed = composeDrafts(parsed.type, parsed.channel, parsed.drafts, directory);
  if (!composed.ok) return { ok: false, code: 'invalid', issues: composed.issues };
  const template = await withStyle(
    parsed.type,
    parsed.channel,
    composed.template,
    style?.ok ? style.value : undefined,
  );
  const preview = await renderPreview(parsed.type, parsed.channel, template, {
    ...(await previewOptions()),
    mentions: directory,
    slots: parsed.slots,
  });
  return { ok: true, preview };
}

async function savedDrafts(of: TemplateType, on: (typeof TEMPLATE_CHANNELS)[number]) {
  const rows = await loadTemplates(of);
  const contentOf = (name: TemplateScope) => rows.find((row) => row.scope === name)?.content;
  return { all: contentOf('all'), own: contentOf(on) };
}

/** The test of a channel: see `sendTemplateTest`. */
export async function sendTemplateTestMessage(input: unknown): Promise<TestOutcome> {
  const editor = await requireTemplateEditor();
  const parsed = z
    .object({
      type,
      channel,
      drafts: drafts.optional(),
      withMentions: z.boolean(),
      style: content.optional(),
    })
    .parse(input);
  // from the list of the notifications, what is tested is what is saved
  const written = parsed.drafts ?? (await savedDrafts(parsed.type, parsed.channel));
  return sendTemplateTest({
    ...parsed,
    drafts: written,
    to: editor.user.email ?? null,
    login: editor.user.login,
  });
}

export interface HistoryEntry {
  version: number;
  /** What made this version: a save, a return to the platform's own, or the restoring of an older version; or the conversion of the templates written before the style. */
  action: 'save' | 'reset' | 'restore' | 'convert';
  restoredFrom?: number;
  authorLogin: string;
  createdAt: string;
  /** Nothing to restore: this version was a return to the platform's own. */
  reset: boolean;
}

/** The versions kept for a notification and a scope, newest first. */
export async function loadHistory(input: unknown): Promise<{ entries: HistoryEntry[] }> {
  await requireTemplateEditor();
  const parsed = z.object({ type, scope }).parse(input);
  const rows = await prisma.notificationTemplateVersion.findMany({
    where: { type: parsed.type, scope: parsed.scope },
    orderBy: { version: 'desc' },
    select: { version: true, action: true, authorLogin: true, createdAt: true, content: true },
  });
  return {
    entries: rows.map((row) => ({
      version: row.version,
      action: row.action.startsWith('restore')
        ? 'restore'
        : row.action === 'reset' || row.action === 'convert'
          ? row.action
          : 'save',
      ...(row.action.startsWith('restore:') && { restoredFrom: Number(row.action.slice(8)) }),
      authorLogin: row.authorLogin,
      createdAt: row.createdAt.toISOString(),
      reset: row.content === null,
    })),
  };
}
