import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ findMany: vi.fn(), staff: vi.fn() }));
vi.mock('@/lib/prisma', () => ({ prisma: { user: { findMany: mocks.findMany } } }));
vi.mock('@/lib/events/intra-audience', () => ({ staffAudience: mocks.staff }));

const { peopleOf } = await import('./mention-people');

const PEOPLE = [
  { discordUserId: '111111111111111111', slackUserId: null },
  { discordUserId: null, slackUserId: 'U04ABCD1234' },
  { discordUserId: null, slackUserId: null },
];

beforeEach(() => {
  vi.resetAllMocks();
  mocks.findMany.mockResolvedValue(PEOPLE);
});

const askedFor = () => mocks.findMany.mock.calls[0]![0].where;

describe('whom each group stands for', () => {
  it('is the people of the group who gave an id, platform by platform', async () => {
    expect(await peopleOf(['owners'], {})).toEqual({
      owners: { discord: ['111111111111111111'], slack: ['U04ABCD1234'] },
    });
    expect(askedFor()).toEqual({ status: 'OWNER' });
  });

  it.each([
    ['validators', 'events.validate'],
    ['managers', 'members.manage'],
  ] as const)(
    '%s: whoever holds %s, the owners and a role that holds everything included',
    async (group, right) => {
      await peopleOf([group], {});
      expect(askedFor()).toEqual({
        OR: [
          { status: 'OWNER' },
          {
            status: 'MEMBER',
            role: { OR: [{ allPermissions: true }, { permissions: { has: right } }] },
          },
        ],
      });
    },
  );

  it('the members in charge and the author: those logins, among the accounts that are approved', async () => {
    await peopleOf(['assignees'], { assignees: ['paula', 'sam'], author: 'max' });
    expect(askedFor()).toEqual({
      status: { in: ['MEMBER', 'OWNER'] },
      login: { in: ['paula', 'sam'] },
    });
    mocks.findMany.mockClear();
    await peopleOf(['author'], { assignees: ['paula', 'sam'], author: 'max' });
    expect(askedFor().login).toEqual({ in: ['max'] });
  });

  it('nobody, and no query, when nobody is in charge or the author is not known', async () => {
    const nobody = { discord: [], slack: [] };
    expect(await peopleOf(['assignees', 'author'], { assignees: [] })).toEqual({
      assignees: nobody,
      author: nobody,
    });
    expect(mocks.findMany).not.toHaveBeenCalled();
  });

  it('nobody when the group cannot be read: the others are still there', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    mocks.staff.mockRejectedValue(new Error('down'));
    const people = await peopleOf(['staff', 'owners'], {});
    expect(people.staff).toBeUndefined();
    expect(people.owners?.discord).toEqual(['111111111111111111']);
  });
});
