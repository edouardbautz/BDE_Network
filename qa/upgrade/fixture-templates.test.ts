import { describe, expect, it, vi } from 'vitest';
import type { NotificationEvent } from '@/config/schema';
import { planConversion, type TemplateRow } from '@/lib/notifications/templates/convert';
import { safePlan } from '@/lib/notifications/templates/convert-run';
import { ITEMS } from '@/lib/notifications/templates/catalog';
import { directoryKey, type MentionDirectory } from '@/lib/notifications/templates/mentions';
import { validateTemplate } from '@/lib/notifications/templates/schema';
import type { TemplateChannel, TemplateType } from '@/lib/notifications/templates/types';
import { EXPECTED, OLD_MENTION, OLD_TEMPLATES, sorted } from './fixture-templates';

vi.mock('@/lib/prisma', () => ({ prisma: {} }));
vi.mock('@/config', () => ({
  getConfig: () => ({
    bde: {
      name: 'BDE Test',
      defaultLocale: 'fr',
      timezone: 'Europe/Paris',
      accentColor: '#2f5bea',
    },
  }),
}));

/** Where the platform of the update suite sends each notification (`NOTIFICATION_BOXES`, `stack.ts`). */
const SENT: Partial<Record<NotificationEvent, TemplateChannel[]>> = {
  memberPending: ['email'],
  memberApproved: ['discord'],
  memberRemoved: ['slack'],
  eventConfirmed: ['discord'],
  eventReminder: ['email'],
};

const directory = {
  [directoryKey(OLD_MENTION.platform, OLD_MENTION.key)]: OLD_MENTION,
} as unknown as MentionDirectory;
const rows = OLD_TEMPLATES as unknown as TemplateRow[];
const active = (type: TemplateType) => SENT[type] ?? [];

describe('the templates of the update suite', () => {
  it('are templates the platform accepts', () => {
    for (const row of rows) {
      expect(validateTemplate(row.type, row.scope, row.content, directory), row.type).toMatchObject(
        { ok: true },
      );
    }
  });

  it('come to the style and the templates the suite expects, with no message changed', async () => {
    const whole = planConversion(rows, directory, active, Object.keys(ITEMS) as TemplateType[], {
      style: true,
    });
    const { plan, report } = await safePlan(rows, directory, active);
    expect(plan).toEqual(whole.plan); // the largest plan is the one kept: nothing would have been drawn otherwise
    expect(plan.style).toEqual(EXPECTED.style);
    const templates = [...plan.contents]
      .flatMap(([type, scopes]) =>
        Object.entries(scopes).map(([scope, content]) => ({ type, scope, content })),
      )
      .sort((a, b) => (`${a.type}/${a.scope}` < `${b.type}/${b.scope}` ? -1 : 1));
    expect(sorted(templates)).toEqual(sorted(EXPECTED.templates));
    expect(report.styleTypes).toBe(5);
  });
});
