import { cleanup, render, screen } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { createTranslator } from 'use-intl/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import fr from '../../../../../messages/fr.json';

/** The link of one's own calendar is offered to who may see the events, and to nobody else: for the others it answers nothing. */

const mocks = vi.hoisted(() => ({
  session: vi.fn(),
  enabled: true,
  ensureCalendarToken: vi.fn(async () => 'token-of-the-link'),
}));

vi.mock('next-intl/server', () => ({
  getTranslations: async (namespace: string) =>
    createTranslator({ locale: 'fr', messages: fr, namespace: namespace as never }),
}));
vi.mock('@/lib/auth/require-session', () => ({ requireApprovedSession: mocks.session }));
vi.mock('@/lib/events/export', () => ({ ensureCalendarToken: mocks.ensureCalendarToken }));
vi.mock('@/lib/events/origin', () => ({ getOrigin: async () => 'https://bde.example' }));
vi.mock('@/lib/page-title', () => ({ pageTitle: () => undefined }));
vi.mock('@/config', () => ({
  getConfig: () => ({ modules: { enabled: mocks.enabled ? ['events'] : [] } }),
}));
vi.mock('./actions', () => ({ regenerateMyCalendarToken: vi.fn() }));
vi.mock('@/components/layout/page-header', () => ({ PageHeader: () => null }));
vi.mock('@/i18n/client-messages', () => ({
  ClientMessages: ({ children }: { children: React.ReactNode }) => children,
}));

const { default: ProfilePage } = await import('./page');

const holding = (...permissions: string[]) => ({
  user: {
    id: 'u1',
    login: 'ada',
    name: 'Ada',
    status: 'MEMBER',
    roleId: 'r1',
    roleName: 'Rôle',
    permissions,
    holdsAll: false,
  },
  requiredIds: [],
});

async function show() {
  render(
    <NextIntlClientProvider locale="fr" messages={fr}>
      {await ProfilePage()}
    </NextIntlClientProvider>,
  );
}

describe('the personal calendar link of the profile', () => {
  afterEach(cleanup);
  beforeEach(() => {
    mocks.enabled = true;
    mocks.ensureCalendarToken.mockClear();
  });

  it('is there for somebody who sees the events', async () => {
    mocks.session.mockResolvedValue(holding('events.view'));
    await show();
    expect(screen.getByText(fr.profile.calendar.title)).toBeTruthy();
    expect(mocks.ensureCalendarToken).toHaveBeenCalledWith('u1');
  });

  it("is not there for the school's staff, whose link would answer nothing, and none is made", async () => {
    mocks.session.mockResolvedValue(holding('events.intra_publish'));
    await show();
    expect(screen.queryByText(fr.profile.calendar.title)).toBeNull();
    expect(mocks.ensureCalendarToken).not.toHaveBeenCalled();
  });

  it('is not there while the events are turned off', async () => {
    mocks.enabled = false;
    mocks.session.mockResolvedValue(holding('events.view'));
    await show();
    expect(screen.queryByText(fr.profile.calendar.title)).toBeNull();
  });
});
