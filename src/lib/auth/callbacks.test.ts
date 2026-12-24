import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { JWT } from '@auth/core/jwt';
import type { Session, User } from 'next-auth';

/**
 * Removing a member deletes their User row, but the JWT in their browser stays
 * valid for up to 30 days. These callbacks are what turns that cookie into
 * "signed out" instead of "signed in as nobody" (a session without id or role,
 * which the permission helpers used to treat as an approved member).
 */

vi.mock('@/lib/prisma', () => ({ prisma: { user: { findUnique: vi.fn() } } }));
vi.mock('@/config', () => ({ getConfig: vi.fn(() => ({ modules: { enabled: ['events'] } })) }));

const { prisma } = await import('@/lib/prisma');
const { jwtCallback, sessionCallback } = await import('./callbacks');

const findUnique = vi.mocked(prisma.user.findUnique);

const dbUser = {
  id: 'u1',
  login: 'alice',
  fullName: 'Alice A',
  email: 'alice@example.org',
  photoUrl: null,
  campus: 'Paris',
  status: 'MEMBER',
  roleId: 'role-member',
  role: { name: 'Membre', permissions: ['events.view'], allPermissions: false },
};

function session(): Session {
  return {
    user: { name: 'alice', email: 'alice@example.org' },
    expires: '2099-01-01T00:00:00.000Z',
  } as Session;
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe('jwtCallback', () => {
  it('stores the login at sign-in without another lookup', async () => {
    const token = await jwtCallback({ token: {} as JWT, user: { login: 'alice' } as User });

    expect(token).toEqual({ login: 'alice' });
    expect(findUnique).not.toHaveBeenCalled();
  });

  it('keeps the session while the account still exists', async () => {
    findUnique.mockResolvedValue(dbUser as never);
    const token: JWT = { login: 'alice' };

    await expect(jwtCallback({ token })).resolves.toBe(token);
    expect(findUnique).toHaveBeenCalledWith({ where: { login: 'alice' }, include: { role: true } });
  });

  it('ends the session once the account was removed', async () => {
    findUnique.mockResolvedValue(null);

    await expect(jwtCallback({ token: { login: 'ghost' } })).resolves.toBeNull();
  });

  it('ends a session whose token carries no login, without querying', async () => {
    await expect(jwtCallback({ token: {} })).resolves.toBeNull();
    expect(findUnique).not.toHaveBeenCalled();
  });
});

describe('one request, one read of the account', () => {
  it('builds the session from what the jwt callback read, without reading again', async () => {
    findUnique.mockResolvedValue(dbUser as never);
    const token: JWT = { login: 'alice' };

    await jwtCallback({ token });
    const result = await sessionCallback({ session: session(), token });

    expect(findUnique).toHaveBeenCalledTimes(1);
    expect(result.user).toMatchObject({ id: 'u1', roleName: 'Membre' });
  });

  it('reads the account for a token the jwt callback did not see', async () => {
    findUnique.mockResolvedValue(dbUser as never);

    await sessionCallback({ session: session(), token: { login: 'alice' } });

    expect(findUnique).toHaveBeenCalledTimes(1);
  });

  it('never shares the read between two requests: another token is read again', async () => {
    findUnique.mockResolvedValue(dbUser as never);
    await jwtCallback({ token: { login: 'alice' } });
    const next: JWT = { login: 'alice' };
    await jwtCallback({ token: next });
    findUnique.mockResolvedValue({
      ...dbUser,
      roleId: 'role-other',
      role: { name: 'Autre', permissions: [], allPermissions: false },
    } as never);

    const result = await sessionCallback({ session: session(), token: { login: 'alice' } });

    expect(result.user).toMatchObject({ roleName: 'Autre' });
  });
});

describe('sessionCallback', () => {
  it('fills the session from the database row, with the rights of the role', async () => {
    findUnique.mockResolvedValue(dbUser as never);

    const result = await sessionCallback({ session: session(), token: { login: 'alice' } });

    expect(findUnique).toHaveBeenCalledWith({ where: { login: 'alice' }, include: { role: true } });
    expect(result.user).toMatchObject({
      id: 'u1',
      login: 'alice',
      status: 'MEMBER',
      roleId: 'role-member',
      roleName: 'Membre',
      permissions: ['events.view'],
      holdsAll: false,
      campus: 'Paris',
      name: 'Alice A',
    });
  });

  it('gives an owner every permission and no role', async () => {
    findUnique.mockResolvedValue({ ...dbUser, status: 'OWNER', roleId: null, role: null } as never);

    const result = await sessionCallback({ session: session(), token: { login: 'alice' } });

    expect(result.user).toMatchObject({
      status: 'OWNER',
      roleId: null,
      roleName: null,
      holdsAll: true,
    });
    expect(result.user.permissions).toContain('members.manage');
    expect(result.user.permissions).toContain('events.validate');
  });

  it('gives a pending account nothing', async () => {
    findUnique.mockResolvedValue({
      ...dbUser,
      status: 'PENDING',
      roleId: null,
      role: null,
    } as never);

    const result = await sessionCallback({ session: session(), token: { login: 'alice' } });

    expect(result.user).toMatchObject({ status: 'PENDING', permissions: [], holdsAll: false });
  });

  it('brings the choices of the account, and only whether it has a calendar link: never the link', async () => {
    findUnique.mockResolvedValue({
      ...dbUser,
      homeStepsHidden: true,
      eventFormShowAll: true,
      calendarToken: 'the-link-is-a-secret',
    } as never);
    const result = await sessionCallback({ session: session(), token: { login: 'alice' } });
    expect(result.user).toMatchObject({
      homeStepsHidden: true,
      eventFormShowAll: true,
      hasCalendarLink: true,
    });
    expect(JSON.stringify(result)).not.toContain('the-link-is-a-secret');

    findUnique.mockResolvedValue({ ...dbUser, calendarToken: null } as never);
    const without = await sessionCallback({ session: session(), token: { login: 'alice' } });
    expect(without.user.hasCalendarLink).toBe(false);
  });

  it('ignores the permissions of a module that is not enabled', async () => {
    findUnique.mockResolvedValue({
      ...dbUser,
      role: {
        name: 'Finance',
        permissions: ['events.view', 'finance.manage'],
        allPermissions: false,
      },
    } as never);

    const result = await sessionCallback({ session: session(), token: { login: 'alice' } });

    expect(result.user.permissions).toEqual(['events.view']);
  });

  it('refuses a member without a role (the database cannot store one) instead of a half-filled session', async () => {
    findUnique.mockResolvedValue({ ...dbUser, roleId: null, role: null } as never);

    await expect(
      sessionCallback({ session: session(), token: { login: 'alice' } }),
    ).rejects.toThrow('No account');
  });

  it('refuses instead of returning a half-filled session when the account is gone', async () => {
    findUnique.mockResolvedValue(null);

    await expect(
      sessionCallback({ session: session(), token: { login: 'ghost' } }),
    ).rejects.toThrow('No account');
  });

  it('refuses a token without a login, without querying', async () => {
    await expect(sessionCallback({ session: session(), token: {} })).rejects.toThrow('No account');
    expect(findUnique).not.toHaveBeenCalled();
  });
});
