import { LayoutGrid, Plus } from 'lucide-react';
import { getLocale, getTranslations } from 'next-intl/server';
import { getConfig } from '@/config';
import { AccountCard } from '@/components/dashboard/account-card';
import { IntraToDoCard } from '@/components/dashboard/intra-to-do-card';
import { NextEventCard } from '@/components/dashboard/next-event-card';
import { ProposalsCard } from '@/components/dashboard/proposals-card';
import { StepsCard } from '@/components/dashboard/steps-card';
import { ToDoCard, type ToDo } from '@/components/dashboard/to-do-card';
import { UpcomingList } from '@/components/dashboard/upcoming-list';
import { EmptyState } from '@/components/galets/empty-state';
import { cardSurface, pillButton } from '@/components/galets/styles';
import { PageHeader } from '@/components/layout/page-header';
import { OAuthRejectedAlert } from '@/components/settings/oauth-rejected-alert';
import { UpdateBanner } from '@/components/updates/update-banner';
import { accountLabel } from '@/lib/account-label';
import { checkFortyTwoCredentials } from '@/lib/auth/oauth-check';
import { requireApprovedSession } from '@/lib/auth/require-session';
import { getEventsAccess, getIntraAccess, isEventsModuleEnabled } from '@/lib/events/access';
import { getCategories } from '@/lib/events/categories';
import { formatShortDate } from '@/lib/events/format';
import { listOwnProposals, listUpcomingOccurrences } from '@/lib/events/queries';
import { daysFromToday } from '@/lib/events/relative';
import { draftVisibility } from '@/lib/events/review';
import {
  can,
  canManageSettings,
  MEMBERS_MANAGE,
  NOTIFICATIONS_TEMPLATES,
  ROLES_MANAGE,
} from '@/lib/permissions';
import { Link } from '@/i18n/navigation';
import { pageTitle } from '@/lib/page-title';
import { initialsOf } from '@/lib/initials';
import { introFor } from '@/lib/home/intro';
import { firstAccessRequests, hasLinkedChannel, ownerFacts } from '@/lib/home/queries';
import { waitingFor } from '@/lib/home/waiting';
import { memberSteps, ownerSteps, stepsLeft, type Step } from '@/lib/home/steps';
import { cn } from '@/lib/utils';
import { hideHomeSteps } from './actions';
import { ClientMessages } from '@/i18n/client-messages';

export const dynamic = 'force-dynamic';
export const generateMetadata = pageTitle('dashboard', 'title');

/** How many of the people who ask for access are named; the others are counted. */
const NAMES_SHOWN = 2;

export default async function DashboardPage() {
  const session = await requireApprovedSession();
  const [t, tEvents, tRoles, locale] = await Promise.all([
    getTranslations('dashboard'),
    getTranslations('events'),
    getTranslations('roles'),
    getLocale(),
  ]);

  const config = getConfig();
  const timeZone = config.bde.timezone;
  const now = new Date();
  // null when the events module is disabled — then nothing about it is queried or shown.
  const eventsAccess = await getEventsAccess();
  const upcoming = eventsAccess
    ? await listUpcomingOccurrences({
        now,
        limit: 5,
        ...draftVisibility(eventsAccess),
      })
    : [];
  const [next, ...others] = upcoming;

  // Only an owner can fix a 42 application that 42 refuses, and only an owner is told (and sent to the settings).
  const oauthRejected =
    canManageSettings(session.user) && (await checkFortyTwoCredentials()) === 'rejected';

  const displayName = session.user.name ?? session.user.login;
  const firstName = displayName.split(/\s+/)[0] ?? displayName;

  const isOwner = canManageSettings(session.user);
  const canManageMembers = can(session.user, MEMBERS_MANAGE);
  const canPropose = eventsAccess?.canCreate ?? false;
  const canValidate = eventsAccess?.canValidate ?? false;
  const intraAccess = await getIntraAccess();

  // One's first steps: an owner sets the BDE up, a member joins it. Whoever sees neither the settings nor the events has none.
  const { homeStepsHidden, hasCalendarLink } = session.user;
  const steps: readonly Step[] =
    homeStepsHidden || !(isOwner || eventsAccess)
      ? []
      : stepsLeft<Step>(
          isOwner
            ? ownerSteps(await ownerFacts(isEventsModuleEnabled()))
            : memberSteps({
                idsAsked: session.requiredIds.length > 0,
                hasCalendarLink,
              }),
        );

  // What waits for an answer. The staff, who sees no calendar, has its requests as its whole page (below).
  const [{ proposals: waiting, requests, intra }, proposals] = await Promise.all([
    waitingFor(
      canValidate,
      canManageMembers,
      intraAccess !== null && (intraAccess.canPublish || intraAccess.canSend),
      intraAccess?.canSend ?? false,
    ),
    canPropose && !canValidate ? listOwnProposals(session.user.login, now) : [],
  ]);
  const toPublish = intra ?? 0;
  const toDo: ToDo[] = [];
  if (waiting && waiting.count > 0) {
    const days = waiting.oldest ? -daysFromToday(waiting.oldest, now, timeZone) : 0;
    toDo.push({
      id: 'proposals',
      href: '/events/review',
      title: t('toDo.proposals.title', { count: waiting.count }),
      detail: t('toDo.proposals.detail', { count: waiting.count, days: Math.max(0, days) }),
    });
  }
  if (requests) {
    const named = await firstAccessRequests(NAMES_SHOWN);
    toDo.push({
      id: 'access',
      href: '/members',
      title: t('toDo.access.title', { count: requests }),
      detail: t('toDo.access.detail', {
        names: named.join(', '),
        others: requests - named.length,
      }),
    });
  }
  if (eventsAccess && toPublish > 0) {
    toDo.push({
      id: 'intra',
      href: '/events/intra',
      title: t(intraAccess?.canSend ? 'toDo.staffForm.title' : 'toDo.intra.title', {
        count: toPublish,
      }),
      detail: t(intraAccess?.canSend ? 'toDo.staffForm.detail' : 'toDo.intra.detail'),
    });
  }
  const answers = toDo.length;
  // Advice to an owner who is still setting the BDE up; whoever hid the steps has decided.
  if (isOwner && steps.length > 0 && !hasLinkedChannel()) {
    toDo.push({
      id: 'channel',
      href: '/notifications',
      title: t('toDo.channel.title'),
      detail: t('toDo.channel.detail'),
    });
  }

  const intro = introFor({
    isOwner,
    canValidate,
    canPropose,
    canView: eventsAccess !== null,
    canPublishOnIntra: intraAccess?.canPublish ?? false,
    canManageMembers,
    hasOtherPages:
      intraAccess !== null ||
      can(session.user, ROLES_MANAGE) ||
      can(session.user, NOTIFICATIONS_TEMPLATES),
  });
  const createLabel = tEvents(canValidate ? 'new' : 'propose');

  // The upcoming events go under the next one, or beside it when nothing else fills the narrow column.
  const upcomingList = eventsAccess && (
    <UpcomingList
      occurrences={next ? others : []}
      categories={getCategories()}
      timeZone={timeZone}
      canCreate={canPropose}
      canValidate={canValidate}
      narrow={steps.length === 0}
    />
  );

  return (
    <>
      <PageHeader
        eyebrow={formatShortDate(now, locale, timeZone)}
        title={t('greeting', { name: firstName })}
        actions={
          eventsAccess?.canCreate ? (
            <Link href="/events/new" className={pillButton({ size: 'lg' })}>
              <Plus aria-hidden="true" className="size-5" />
              {createLabel}
            </Link>
          ) : undefined
        }
      />

      {/* One sentence: what this person can do here. Nobody explains the platform to a new member, so the first screen does.
          `relative`: it goes up into the space of the header, which would otherwise lie over its link. */}
      <p className="text-body text-muted-foreground relative -mt-2 mb-4 max-w-[68ch] sm:-mt-3 sm:mb-5">
        {answers > 0
          ? t('intro.waiting', { count: answers })
          : intro === 'reader' && steps.length > 0
            ? t('intro.newcomer')
            : t.rich(`intro.${intro}`, {
                a: (chunks) => (
                  <Link href="/profile#calendar" className="text-ink underline underline-offset-3">
                    {chunks}
                  </Link>
                ),
              })}
      </p>

      <div className="flex flex-col gap-3 sm:gap-4">
        {oauthRejected && <OAuthRejectedAlert withLink />}

        {/* Only an owner can update the platform, and only an owner is told (the route says 404 to anybody else). */}
        {canManageSettings(session.user) && (
          <ClientMessages
            of={['updates.banner', 'profile.calendar.copied', 'profile.calendar.copy']}
          >
            <UpdateBanner enabled={config.updates.check} />
          </ClientMessages>
        )}

        <div className="grid grid-cols-1 gap-3 sm:gap-4 lg:grid-cols-12">
          {/* The wide column: what the person has to do or waits for, the one accent moment, then what comes next. */}
          {(eventsAccess || intraAccess?.canPublish || toDo.length > 0) && (
            <div className="flex min-w-0 flex-col gap-3 sm:gap-4 lg:col-span-8">
              {toDo.length > 0 && <ToDoCard items={toDo} />}
              {proposals.length > 0 && (
                <ProposalsCard proposals={proposals} now={now} timeZone={timeZone} />
              )}
              {next && <NextEventCard occurrence={next} now={now} timeZone={timeZone} />}
              {steps.length > 0 && upcomingList}
              {/* The school's staff has no calendar here: what it came for is its whole home page. */}
              {!eventsAccess && intraAccess?.canPublish && <IntraToDoCard count={toPublish} />}
            </div>
          )}

          {/* The narrow column: the first steps, else the next dates. A phone shows a newcomer the steps first. */}
          <div
            className={cn(
              'flex min-w-0 flex-col gap-3 sm:gap-4 lg:col-span-4',
              steps.length > 0 && !isOwner && toDo.length === 0 && 'max-lg:order-first',
            )}
          >
            {steps.length > 0 ? (
              <StepsCard steps={steps} hide={hideHomeSteps} />
            ) : (
              (upcomingList ?? (
                <AccountCard
                  name={displayName}
                  initials={initialsOf(displayName)}
                  image={session.user.image ?? null}
                  detail={`${session.user.login} · ${session.user.campus}`}
                  roleLabel={accountLabel(session.user, tRoles)}
                />
              ))
            )}
          </div>

          {config.modules.enabled.length === 0 && (
            <section className={cn(cardSurface, 'lg:col-span-12')}>
              <EmptyState
                icon={LayoutGrid}
                title={t('empty.title')}
                description={t('empty.description')}
                action={
                  can(session.user, MEMBERS_MANAGE) ? (
                    <Link
                      href="/members"
                      className={pillButton({ variant: 'secondary', size: 'md' })}
                    >
                      {t('empty.cta')}
                    </Link>
                  ) : undefined
                }
              />
            </section>
          )}
        </div>
      </div>
    </>
  );
}
