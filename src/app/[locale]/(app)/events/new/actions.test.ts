import { beforeEach, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ access: vi.fn(), update: vi.fn() }));
vi.mock('@/lib/events/access', () => ({ requireEventsProposer: mocks.access }));
vi.mock('@/lib/prisma', () => ({ prisma: { user: { update: mocks.update } } }));

const { saveEventFormView } = await import('./actions');

beforeEach(() => {
  vi.clearAllMocks();
  mocks.access.mockResolvedValue({ session: { user: { id: 'u1' } } });
});

it.each([true, false])('keeps the choice (%s) on the account of the session', async (showAll) => {
  await saveEventFormView(showAll);
  expect(mocks.update).toHaveBeenCalledWith({
    where: { id: 'u1' },
    data: { eventFormShowAll: showAll },
  });
});

it('is refused to somebody who cannot create events, and to what is not a yes or a no', async () => {
  await expect(saveEventFormView('yes' as unknown as boolean)).rejects.toThrow('Invalid value');
  mocks.access.mockRejectedValue(new Error('Forbidden'));
  await expect(saveEventFormView(true)).rejects.toThrow('Forbidden');
  expect(mocks.update).not.toHaveBeenCalled();
});
