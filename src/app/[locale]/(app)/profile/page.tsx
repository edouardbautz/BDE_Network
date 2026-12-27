import { getTranslations } from 'next-intl/server';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { CopyField } from '@/components/events/copy-field';
import { MentionIdsForm } from '@/components/mention-ids/mention-ids-form';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { accountLabel } from '@/lib/account-label';
import { requireApprovedSession } from '@/lib/auth/require-session';
import { canViewEvents, isEventsModuleEnabled } from '@/lib/events/access';
import { ensureCalendarToken } from '@/lib/events/export';
import { getOrigin } from '@/lib/events/origin';
import { regenerateMyCalendarToken } from './actions';
import { PageHeader } from '@/components/layout/page-header';
import { pageTitle } from '@/lib/page-title';
import { initialsOf } from '@/lib/initials';
import { ClientMessages } from '@/i18n/client-messages';

export const dynamic = 'force-dynamic';
export const generateMetadata = pageTitle('profile', 'title');

export default async function ProfilePage() {
  const session = await requireApprovedSession();

  const [t, tRoles, tIds] = await Promise.all([
    getTranslations('profile'),
    getTranslations('roles'),
    getTranslations('mentionIds'),
  ]);
  const user = session.user;
  const displayName = user.name ?? user.login;
  const initials = initialsOf(displayName);

  // The link follows the rights of its owner: somebody who may not see the events (the school's staff) would copy an address that answers nothing.
  const showCalendar = isEventsModuleEnabled() && canViewEvents(user);
  const feedUrl = showCalendar
    ? `${await getOrigin()}/api/calendar/${await ensureCalendarToken(user.id)}.ics`
    : null;

  // The ids the BDE needs of this person (the platforms it posts on): the session already carries what they gave.
  const mentionIds =
    session.requiredIds.length > 0
      ? { discordUserId: user.discordUserId, slackUserId: user.slackUserId }
      : null;

  return (
    <>
      <PageHeader title={t('title')} />
      <p className="text-body text-muted-foreground -mt-2 mb-4 max-w-[68ch] sm:-mt-3 sm:mb-5">
        {t('subtitle')}
      </p>
      <div className="flex flex-col gap-3 sm:gap-4">
        <Card className="max-w-xl">
          <CardHeader className="flex flex-row items-center gap-3 space-y-0">
            <Avatar size="lg">
              {user.image ? <AvatarImage src={user.image} alt="" /> : null}
              <AvatarFallback>{initials}</AvatarFallback>
            </Avatar>
            <div className="flex min-w-0 flex-col gap-0.5">
              <CardTitle className="truncate" title={displayName}>
                {displayName}
              </CardTitle>
              <CardDescription className="truncate" title={`${user.login} · ${user.campus}`}>
                {user.login} · {user.campus}
              </CardDescription>
            </div>
            <Badge variant="secondary" className="ml-auto">
              {accountLabel(user, tRoles)}
            </Badge>
          </CardHeader>
        </Card>

        {mentionIds && (
          <Card className="max-w-3xl">
            <CardHeader>
              <CardTitle>{t('mentions.title')}</CardTitle>
              <CardDescription>{t('mentions.description')}</CardDescription>
            </CardHeader>
            <CardContent>
              <ClientMessages of={['mentionIds']}>
                <MentionIdsForm
                  platforms={session.requiredIds}
                  initial={{
                    discordUserId: mentionIds.discordUserId ?? '',
                    slackUserId: mentionIds.slackUserId ?? '',
                  }}
                  submit={tIds('gateSubmit')}
                  mode="profile"
                  guidesOpen={false}
                  idPrefix="profile-id"
                />
              </ClientMessages>
            </CardContent>
          </Card>
        )}

        {feedUrl && (
          <Card id="calendar" className="max-w-3xl scroll-mt-16">
            <CardHeader>
              <CardTitle>{t('calendar.title')}</CardTitle>
              <CardDescription>{t('calendar.description')}</CardDescription>
            </CardHeader>
            <CardContent className="flex flex-col gap-4">
              <ClientMessages of={['profile.calendar.copied', 'profile.calendar.copy']}>
                <CopyField id="calendar-feed-url" value={feedUrl} label={t('calendar.linkLabel')} />
              </ClientMessages>

              <ul className="text-muted-foreground list-disc space-y-1 pl-5 text-body">
                <li>{t('calendar.google')}</li>
                <li>{t('calendar.outlook')}</li>
                <li>{t('calendar.apple')}</li>
              </ul>

              <div>
                <ConfirmDialog
                  title={t('calendar.regenerate.title')}
                  description={t('calendar.regenerate.warning')}
                  confirmLabel={t('calendar.regenerate.confirm')}
                  onConfirm={async () => {
                    'use server';
                    return regenerateMyCalendarToken();
                  }}
                >
                  {t('calendar.regenerate.summary')}
                </ConfirmDialog>
              </div>

              <p className="text-muted-foreground text-small">{t('calendar.privacy')}</p>
            </CardContent>
          </Card>
        )}
      </div>
    </>
  );
}
