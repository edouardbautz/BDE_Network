import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/config', () => ({
  getConfig: () => ({
    bde: {
      name: 'BDE Nice',
      defaultLocale: 'fr',
      timezone: 'Europe/Paris',
      accentColor: '#2F5BEA',
    },
  }),
}));
vi.mock('@/lib/prisma', () => ({ prisma: {} }));

import { channelsOfType, ITEMS } from './catalog';
import { planConversion, type TemplateRow } from './convert';
import { TEMPLATE_SCOPES, validateTemplate, type TemplateScope } from './schema';
import type { TemplateChannel, TemplateContent, TemplateType } from './types';

const { differences, safePlan } = await import('./convert-run');

const TYPES = Object.keys(ITEMS) as TemplateType[];
const directory = {
  'discord:bureau': {
    platform: 'discord',
    kind: 'role',
    label: 'Le Bureau',
    externalId: '123456789012345678',
  },
} as const;
const row = (type: TemplateType, scope: TemplateScope, content: unknown): TemplateRow => ({
  type,
  scope,
  content,
});
const sent =
  (...channels: TemplateChannel[]) =>
  (type: TemplateType) =>
    channels.filter((channel) => channelsOfType(type).includes(channel));
const contents = (plan: { contents: Map<TemplateType, unknown> }) =>
  Object.fromEntries(plan.contents);
const before = (rows: TemplateRow[]) => {
  const map = new Map<TemplateType, Partial<Record<TemplateScope, TemplateContent>>>();
  for (const one of rows)
    map.set(one.type, { ...map.get(one.type), [one.scope]: one.content as TemplateContent });
  return map;
};

beforeEach(() => {
  vi.restoreAllMocks();
});

describe('what becomes the style', () => {
  const look = { color: '#e4572e', emoji: '🌴', footer: 'Le BDE de Nice' };

  it('is what every notification that is sent repeats, and only the rest stays on each', async () => {
    const rows = TYPES.flatMap((type) =>
      type === 'memberApproved'
        ? [row(type, 'all', look), row(type, 'email', look)]
        : [
            row(
              type,
              'all',
              type === 'eventReminder' ? { ...look, title: 'Demain : {title}' } : look,
            ),
          ],
    );
    const { plan, report } = await safePlan(rows, directory, sent('discord', 'email'));
    expect(plan.style).toEqual({ color: '#e4572e', emoji: '🌴', signature: 'Le BDE de Nice' });
    expect(contents(plan)).toEqual({
      eventReminder: { all: { title: 'Demain : {title}' } },
      // it said nothing to the author of a proposal, and must not start to
      eventConfirmed: { all: { above: '' } },
    });
    expect(report.styleTypes).toBe(TYPES.length);
  });

  it('is not what a notification that is sent does not say: its message would change', async () => {
    const rows = TYPES.filter((type) => type !== 'memberPending').map((type) =>
      row(type, 'all', look),
    );
    const { plan } = await safePlan(rows, directory, sent('discord'));
    expect(plan.style).toEqual({});
    expect(contents(plan)).toEqual(
      Object.fromEntries(rows.map((one) => [one.type, { all: look }])),
    );
  });

  it('is not held back by a notification that is sent nowhere and that nobody customised', async () => {
    const rows = [row('eventReminder', 'all', look), row('eventProposed', 'all', look)];
    const { plan, report } = await safePlan(rows, directory, (type) =>
      type === 'eventReminder' || type === 'eventProposed' ? ['discord'] : [],
    );
    expect(plan.style.color).toBe('#e4572e');
    expect(report.styleTypes).toBe(2);
    expect(plan.contents.size).toBe(0);
  });

  it('is not one notification alone', () => {
    const { plan } = planConversion(
      [row('eventReminder', 'all', look)],
      directory,
      () => [],
      TYPES,
      {
        style: true,
      },
    );
    expect(plan.style).toEqual({});
  });

  it('leaves a signature that speaks of the event where it is', () => {
    const rows = [
      row('eventReminder', 'all', { footer: '{title}' }),
      row('eventProposed', 'all', { footer: '{title}' }),
    ];
    const { plan } = planConversion(rows, directory, () => [], TYPES, { style: true });
    expect(plan.style).toEqual({});
    expect(plan.contents.size).toBe(2);
  });

  it('is held back by a notification that is sent as the platform does because its template is broken', async () => {
    const rows = [
      row('eventReminder', 'all', look),
      row('eventProposed', 'all', look),
      row('memberPending', 'all', { ...look, title: '{nothing}' }),
    ];
    const active = (type: TemplateType): TemplateChannel[] =>
      rows.some((one) => one.type === type) ? ['discord'] : [];
    const { plan } = await safePlan(rows, directory, active);
    expect(plan.style).toEqual({});
    expect(plan.contents.get('memberPending')).toEqual({ all: rows[2]!.content });
  });
});

describe('what is written once for every channel', () => {
  it('is what the channels say the same way; the rest stays on its channel', async () => {
    const rows = [
      row('eventProposed', 'discord', {
        title: 'Avis ? {title}',
        above: '{@role:bureau}',
        emoji: '👀',
      }),
      row('eventProposed', 'email', { title: 'Avis ? {title}', subject: 'À valider' }),
    ];
    const { plan, report } = await safePlan(rows, directory, sent('discord', 'email'));
    expect(contents(plan)).toEqual({
      eventProposed: {
        all: { title: 'Avis ? {title}', above: '{@role:bureau}', subject: 'À valider' },
        discord: { emoji: '👀' },
      },
    });
    expect(report.merged).toEqual(['eventProposed']);
    expect(report.own).toEqual([{ type: 'eventProposed', channel: 'discord', fields: ['emoji'] }]);
  });

  it('is not what a channel that is sent does not say', async () => {
    const rows = [row('eventProposed', 'discord', { title: 'Avis ? {title}' })];
    const { plan } = await safePlan(rows, directory, sent('discord', 'email'));
    expect(contents(plan)).toEqual({ eventProposed: { discord: { title: 'Avis ? {title}' } } });
  });

  it('stays on its channel when the text for all of them reaches others, even ones that are not sent today', async () => {
    const rows = [
      row('memberRemoved', 'all', { button: { enabled: false } }),
      row('memberRemoved', 'discord', { title: 'Deux' }),
    ];
    const { plan } = planConversion(rows, directory, sent('discord'), TYPES, { style: true });
    expect(contents(plan)).toEqual({
      memberRemoved: { all: { button: { enabled: false } }, discord: { title: 'Deux' } },
    });
  });

  it('drops the copy of a channel that never changed anything', async () => {
    const rows = [
      row('eventReminder', 'all', { title: 'A', button: { label: 'Go' } }),
      row('eventReminder', 'slack', { title: 'A', button: { label: 'Go' } }),
    ];
    const { plan } = await safePlan(rows, directory, sent('discord'));
    expect(contents(plan)).toEqual({
      eventReminder: { all: { title: 'A', button: { label: 'Go' } } },
    });
  });

  it('does not reach the e-mail of an approved member, which is a message of its own', async () => {
    const rows = [
      row('memberApproved', 'discord', { title: 'Salut {name}' }),
      row('memberApproved', 'email', { title: 'Salut {name}' }),
    ];
    const { plan } = await safePlan(rows, directory, sent('discord', 'email'));
    expect(contents(plan)).toEqual({
      memberApproved: { all: { title: 'Salut {name}' }, email: { title: 'Salut {name}' } },
    });
  });
});

/** A small generator, seeded: a failure can be played again. */
function random(seed: number) {
  let state = seed;
  return () => {
    state = (state * 1664525 + 1013904223) % 4294967296;
    return state / 4294967296;
  };
}

describe('any set of templates', () => {
  it('is converted without a message drawn differently, on any channel', async () => {
    let styled = 0;
    let merged = 0;
    for (let seed = 1; seed <= 60; seed += 1) {
      const next = random(seed);
      const pick = <T>(values: readonly T[]): T => values[Math.floor(next() * values.length)]!;
      const common = {
        color: pick(['#e4572e', '#000000']),
        emoji: pick(['🌴', '']),
        footer: 'Us {bde}',
      };
      const rows: TemplateRow[] = [];
      const everywhere = next() < 0.5;
      const active = new Map(
        TYPES.map((type) => [type, channelsOfType(type).filter(() => next() < 0.6)] as const),
      );
      for (const type of TYPES) {
        for (const scope of TEMPLATE_SCOPES) {
          const wanted = scope === 'all' || (type === 'memberApproved' && scope === 'email');
          if (everywhere ? !wanted && next() < 0.7 : next() < 0.6) continue;
          const content: TemplateContent = everywhere ? { ...common } : {};
          if (next() < 0.3) content.color = pick(['#e4572e', '#123456']);
          if (next() < 0.4) content.title = pick(['Un', 'Deux']);
          if (next() < 0.3) content.above = pick(['{@here}', '', '{@role:bureau} salut']);
          if (next() < 0.3) content.button = pick([{ enabled: false }, { label: 'Voir' }]);
          if (next() < 0.3) content.subject = 'Objet';
          if (next() < 0.3)
            content.items = {
              order: 'native',
              list: [{ id: ITEMS[type][0]!, enabled: next() < 0.5 }],
            };
          if (validateTemplate(type, scope, content, directory).ok)
            rows.push(row(type, scope, content));
        }
      }
      const { plan, report } = planConversion(rows, directory, (type) => active.get(type)!, TYPES, {
        style: true,
      });
      expect(
        await differences(before(rows), plan, directory, (type) => active.get(type)!),
        `seed ${seed}`,
      ).toEqual([]);
      if (Object.keys(plan.style).length > 0) styled += 1;
      merged += report.merged.length;
    }
    // the generator really makes both cases
    expect(styled).toBeGreaterThan(5);
    expect(merged).toBeGreaterThan(20);
  }, 60_000);

  it('is left as it is when a plan would change a message', async () => {
    const rows = [row('eventReminder', 'all', { title: 'A' })];
    const plan = { style: { signature: 'New' }, contents: before(rows) };
    expect(await differences(before(rows), plan, directory, sent('discord'))).toContain(
      'eventReminder/discord',
    );
  });
});
