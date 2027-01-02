import { describe, expect, it, vi } from 'vitest';

const queryRaw = vi.hoisted(() =>
  vi.fn(async (_parts: readonly string[], ..._values: unknown[]) => []),
);
vi.mock('@/lib/prisma', () => ({ prisma: { $queryRaw: queryRaw } }));
const { eventsNaming } = await import('./events-naming');

// What the statement finds is held on a real PostgreSQL (`src/test/migrations/events-naming.test.ts`).
describe('the events that name a person to the staff', () => {
  it('asks nothing for nobody', async () => {
    expect(await eventsNaming('')).toEqual([]);
    expect(queryRaw).not.toHaveBeenCalled();
  });

  it('gives the login as a value, never as part of the statement', async () => {
    await eventsNaming("x' OR 1=1");
    const [parts, ...values] = queryRaw.mock.calls[0]!;
    expect(parts.join('')).not.toContain('OR 1=1');
    expect(values).toEqual(["x' OR 1=1", "x' OR 1=1"]);
  });
});
