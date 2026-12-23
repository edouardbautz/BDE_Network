'use client';

import { useTranslations } from 'next-intl';
import { EXAMPLE_PEOPLE, MENTION_GROUPS } from '@/lib/notifications/templates/mention-groups';
import type { MentionView } from '@/lib/notifications/templates/editor-data';
import { TEMPLATE_LIMITS } from '@/lib/notifications/templates/limits';
import type { TemplateIssue } from '@/lib/notifications/templates/schema';
import type { TestOutcome } from '@/lib/notifications/templates/test-send';
import type { VariableNames } from '@/lib/notifications/templates/variable-names';

/** The first segment of a path of an issue (`items.list.2.label` → `items`, `button.url` → `button.url`). */
export const rootOf = (path: string) => (path.startsWith('button.') ? path : path.split('.')[0]!);

/** What is wrong in a template, as a sentence. */
export function useIssueText(names: VariableNames = {}): (issue: TemplateIssue) => string {
  const t = useTranslations('templates.codes');
  return (issue) => {
    const limits: Readonly<Record<string, number>> = TEMPLATE_LIMITS;
    const max = limits[rootOf(issue.path)] ?? limits[issue.path.split('.').at(-1)!] ?? 0;
    const params: Record<string, string | number> = { max, ...issue.params };
    if (typeof params.variable === 'string') {
      params.variable = names[params.variable] ?? params.variable;
    }
    return t.has(issue.code) ? t(issue.code, params) : t('invalid');
  };
}

/** What a test answered on a channel, as a sentence; null when it was sent. */
export function useTestText(): (channel: string, result: TestOutcome) => string | null {
  const t = useTranslations('templates');
  return (channel, result) => {
    if (result.ok) return null;
    if (result.code === 'rateLimited') {
      return t('test.rateLimited', { seconds: result.retryAfterSeconds ?? 10 });
    }
    if (result.code === 'failed') return t('test.failed', { detail: result.detail ?? '' });
    if (result.code === 'invalid') return t('test.invalid');
    return t('test.notConfigured', { channel });
  };
}

/** What the picture calls whoever is mentioned: the example person of a group goes by the group's name. */
export function useMentionLabels(mentions: readonly MentionView[]): Record<string, string> {
  const t = useTranslations('templates.mentions.groups');
  return Object.fromEntries([
    ...mentions.map((mention) => [mention.externalId, mention.label]),
    ...MENTION_GROUPS.flatMap((group) => [
      [EXAMPLE_PEOPLE[group].discord, t(group)],
      [EXAMPLE_PEOPLE[group].slack, t(group)],
    ]),
  ]);
}
