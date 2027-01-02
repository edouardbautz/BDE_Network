import { beforeEach, describe, expect, it, vi } from 'vitest';
import { defaultTemplate } from '@/lib/events/staff-template-default';

const findMany = vi.hoisted(() => vi.fn());
vi.mock('@/lib/prisma', () => ({ prisma: { auditLog: { findMany } } }));
const { readPreviousForms } = await import('./staff-form-history');

const USUAL = defaultTemplate('fr');
const entry = (metadata: unknown, day = 1) => ({
  createdAt: new Date(Date.UTC(2027, 0, day)),
  actorLogin: 'paula',
  metadata,
});

describe('the forms that were replaced', () => {
  beforeEach(() => findMany.mockReset());

  it('are read in the history of the settings, the latest first', async () => {
    findMany.mockResolvedValue([entry({ replaced: USUAL })]);
    expect(await readPreviousForms()).toEqual([
      { at: '2027-01-01T00:00:00.000Z', login: 'paula', template: USUAL },
    ]);
    expect(findMany.mock.calls[0]![0]).toMatchObject({
      where: { action: 'settings.staff_form.update' },
      orderBy: { createdAt: 'desc' },
    });
  });

  it('leave out an entry that holds none, or something that is not a form', async () => {
    const broken = { fields: [{ ...USUAL.fields[0]!, type: 'script' }] };
    findMany.mockResolvedValue([entry(null), entry({}), entry({ replaced: broken })]);
    expect(await readPreviousForms()).toEqual([]);
  });

  it('are ten at most', async () => {
    findMany.mockResolvedValue(Array.from({ length: 15 }, () => entry({ replaced: USUAL })));
    expect(await readPreviousForms()).toHaveLength(10);
  });
});
