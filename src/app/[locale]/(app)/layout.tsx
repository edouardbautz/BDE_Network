import { getTranslations } from 'next-intl/server';
import { getEffectiveSession } from '@/lib/auth/session';
import { getConfig } from '@/config';
import {
  canValidateEvents,
  canViewEvents,
  getEventsAccess,
  getIntraAccess,
} from '@/lib/events/access';
import { countIntraToDo } from '@/lib/events/intra-queries';
import { waitingProposals } from '@/lib/events/queries';
import { isDatabaseReachable } from '@/lib/health';
import {
  can,
  canManageSettings,
  canViewAuditLog,
  MEMBERS_MANAGE,
  NOTIFICATIONS_TEMPLATES,
  ROLES_MANAGE,
} from '@/lib/permissions';
import { accountLabel } from '@/lib/account-label';
import { redirect } from '@/i18n/navigation';
import { AppShell, type CreateAction, type NavItem } from '@/components/layout/app-shell';
import { AccountSheetContent, UserMenu } from '@/components/layout/user-menu';
import { Footer } from '@/components/layout/footer';
import { MentionIdsGate } from '@/components/mention-ids/mention-ids-gate';
import { OwnerEscapeFrame } from '@/components/mention-ids/owner-escape-frame';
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
  const [t, tRoles] = await Promise.all([getTranslations('nav'), getTranslations('roles')]);

  const navItems: NavItem[] = [
    { id: 'dashboard', href: '/dashboard', label: t('dashboard'), shortLabel: t('rail.dashboard') },
  ];
  if (canViewEvents(session.user)) {
    navItems.push({
      id: 'events',
      href: '/events',
      label: t('events'),
      shortLabel: t('rail.events'),
    });
  }
  // Whoever can validate sees what waits for them, counted, in the menu. The permission exists only while the
  // events module is enabled.
  if (canValidateEvents(session.user)) {
    const { count: waiting } = await waitingProposals();
    navItems.push({
      id: 'eventsReview',
      href: '/events/review',
      label: t('eventsReview'),
      shortLabel: t('rail.eventsReview'),
      badge: waiting,
      badgeLabel: t('eventsReviewCount', { count: waiting }),
    });
  }
  // The school's staff sees what it has to publish on the intra, counted; whoever follows the publications sees the same page. Null
  // while the platform does not publish on the intra.
  const intraAccess = await getIntraAccess();
  if (intraAccess) {
    const toDo = intraAccess.canPublish ? await countIntraToDo() : 0;
    navItems.push({
      id: 'eventsIntra',
      href: '/events/intra',
      label: t('eventsIntra'),
      shortLabel: t('rail.eventsIntra'),
      badge: toDo,
      badgeLabel: t('eventsIntraCount', { count: toDo }),
    });
  }
  if (can(session.user, MEMBERS_MANAGE)) {
    navItems.push({
      id: 'members',
      href: '/members',
      label: t('members'),
      shortLabel: t('rail.members'),
    });
  }
  if (can(session.user, ROLES_MANAGE)) {
    navItems.push({ id: 'roles', href: '/roles', label: t('roles'), shortLabel: t('rail.roles') });
  }
  if (can(session.user, NOTIFICATIONS_TEMPLATES)) {
    navItems.push({
      id: 'notifications',
      href: '/notifications',
      label: t('notifications'),
      shortLabel: t('rail.notifications'),
    });
  }
  if (canViewAuditLog(session.user)) {
    navItems.push({
      id: 'auditLog',
      href: '/audit-log',
      label: t('auditLog'),
      shortLabel: t('rail.auditLog'),
    });
  }
  if (canManageSettings(session.user)) {
    navItems.push({
      id: 'settings',
      href: '/settings',
      label: t('settings'),
      shortLabel: t('rail.settings'),
    });
  }

  // What the Create button of a phone offers: only what this person may start.
  const createActions: CreateAction[] = [];
  const eventsAccess = await getEventsAccess();
  if (eventsAccess?.canCreate) {
    const tEvents = await getTranslations('events');
    createActions.push({
      href: '/events/new',
      label: tEvents(eventsAccess.canValidate ? 'new' : 'propose'),
    });
  }

  const account = {
    name: session.user.name ?? session.user.login,
    login: session.user.login,
    image: session.user.image ?? null,
    roleLabel: accountLabel(session.user, tRoles),
  };

  return (
    <AppShell
      bdeName={config.bde.name}
      logoPath={config.bde.logoPath}
      defaultLogo={config.bde.logoPath === DEFAULT_LOGO_PATH}
      navItems={navItems}
      createActions={createActions}
      navLabel={t('menuTitle')}
      navDescription={t('menuDescription')}
      moreLabel={t('more')}
      createLabel={t('create')}
      skipLabel={t('skipToContent')}
      userMenu={<UserMenu {...account} placement="rail" />}
      userMenuMobile={<UserMenu {...account} placement="header" />}
      moreFooter={<AccountSheetContent />}
      footer={<Footer />}
    >
      {children}
    </AppShell>
  );
}
