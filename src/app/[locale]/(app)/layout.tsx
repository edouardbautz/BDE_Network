import { getTranslations } from 'next-intl/server';
import { getEffectiveSession } from '@/lib/auth/session';
import { getConfig } from '@/config';
import {
  canValidateEvents,
  canViewEvents,
  getEventsAccess,
  getIntraAccess,
} from '@/lib/events/access';
import { staffForm } from '@/lib/events/intra-config';
import { isDatabaseReachable } from '@/lib/health';
import { waitingFor } from '@/lib/home/waiting';
import { buildNavItems } from '@/lib/navigation';
import {
  can,
  canManageSettings,
  MEMBERS_MANAGE,
  NOTIFICATIONS_TEMPLATES,
  ROLES_MANAGE,
} from '@/lib/permissions';
import { accountLabel } from '@/lib/account-label';
import { redirect } from '@/i18n/navigation';
import { AppShell, type CreateAction } from '@/components/layout/app-shell';
import { UserMenu } from '@/components/layout/user-menu';
import { Footer } from '@/components/layout/footer';
import { MentionIdsGate } from '@/components/mention-ids/mention-ids-gate';
import { OwnerEscapeFrame } from '@/components/mention-ids/owner-escape-frame';
import { Tutorial } from '@/components/tutorial/tutorial';
import { tutorialTrackOf } from '@/lib/tutorial/access';
import { OwnerIdsNotice } from '@/components/mention-ids/owner-ids-notice';

export const dynamic = 'force-dynamic';

/** The mark every platform starts with: a BDE that has not uploaded its own logo shows its initials on the accent instead. */
const DEFAULT_LOGO_PATH = '/logo.svg';

export default async function AppLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  const session = await getEffectiveSession();

  if (!session?.user) {
    // With the database down Auth.js reports no session: don't send a signed-in
    // member to the login page as if they had been logged out.
    if (!(await isDatabaseReachable())) {
      redirect({ href: '/unavailable', locale });
      return null;
    }
    redirect({ href: '/', locale });
    return null;
  }

  // An id the BDE needs is missing. An account that waits for approval gives it on a page of its own before the waiting page; an approved one is
  // asked in a window that cannot be closed, over a page where nothing else is drawn: its session holds nothing until it has answered.
  if (session.missingIds.length > 0) {
    if (session.realStatus === 'PENDING') {
      redirect({ href: '/identifiers', locale });
      return null;
    }
    // A real owner is never locked out: the settings, where the channel that asks the id is removed, stay open to them (and nothing else).
    if (session.ownerEscape) {
      return (
        <OwnerEscapeFrame
          gate={<MentionIdsGate session={session} />}
          notice={<OwnerIdsNotice missing={session.missingIds} />}
        >
          {children}
        </OwnerEscapeFrame>
      );
    }
    return <MentionIdsGate session={session} />;
  }

  if (session.user.status === 'PENDING') {
    redirect({ href: '/pending', locale });
    return null;
  }

  const config = getConfig();
  const [t, tRoles, tEvents] = await Promise.all([
    getTranslations('nav'),
    getTranslations('roles'),
    getTranslations('events'),
  ]);
  const { user } = session;
  const [eventsAccess, intraAccess] = await Promise.all([getEventsAccess(), getIntraAccess()]);

  // What waits is counted only for whoever can answer it: nobody else is told a number, and nothing is asked of the database for them.
  const waiting = await waitingFor(
    canValidateEvents(user),
    can(user, MEMBERS_MANAGE),
    intraAccess !== null && (intraAccess.canPublish || intraAccess.canSend),
    intraAccess?.canSend ?? false,
  );
  const navItems = buildNavItems(
    {
      events: canViewEvents(user),
      proposals: waiting.proposals && waiting.proposals.count,
      intra: intraAccess ? (waiting.intra ?? 0) : null,
      byForm: staffForm() !== null,
      requests: waiting.requests,
      roles: can(user, ROLES_MANAGE),
      notifications: can(user, NOTIFICATIONS_TEMPLATES),
      settings: canManageSettings(user),
    },
    t,
  );

  // The round button of a phone: only for whoever may start something.
  const createAction: CreateAction | null = eventsAccess?.canCreate
    ? { href: '/events/new', label: tEvents(eventsAccess.canValidate ? 'new' : 'propose') }
    : null;

  const account = {
    name: session.user.name ?? session.user.login,
    login: session.user.login,
    image: session.user.image ?? null,
    roleLabel: accountLabel(session.user, tRoles),
    hasTutorial: (await tutorialTrackOf(session)) !== null,
  };

  return (
    <>
      {/* before the page, so that the keyboard finds it first */}
      <Tutorial session={session} />
      <AppShell
        bdeName={config.bde.name}
        logoPath={config.bde.logoPath}
        defaultLogo={config.bde.logoPath === DEFAULT_LOGO_PATH}
        navItems={navItems}
        createAction={createAction}
        navLabel={t('menuTitle')}
        skipLabel={t('skipToContent')}
        userMenu={<UserMenu {...account} placement="rail" />}
        userMenuMobile={<UserMenu {...account} placement="header" />}
        footer={<Footer />}
      >
        {children}
      </AppShell>
    </>
  );
}
