import { FileWarning, ShieldAlert } from 'lucide-react';
import { getTranslations } from 'next-intl/server';
import { redirect } from '@/i18n/navigation';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { BackupsSection } from '@/components/settings/backups-section';
import { DuplicateIdsAlert } from '@/components/settings/duplicate-ids-alert';
import { OAuthRejectedAlert } from '@/components/settings/oauth-rejected-alert';
import { UpdateBanner } from '@/components/updates/update-banner';
import { SettingsList } from '@/components/settings/settings-list';
import { SettingsPanels } from '@/components/settings/settings-panels';
import { getConfig } from '@/config';
import { channelsFor } from '@/config/schema';
import { checkFortyTwoCredentials } from '@/lib/auth/oauth-check';
import { readOverview } from '@/lib/backups/list';
import { readBackupNotice } from '@/lib/backups/notice';
import { backupDir } from '@/lib/backups/service';
import { duplicateMentionIds } from '@/lib/mention-ids/taken';
import { prisma } from '@/lib/prisma';
import { PageHeader } from '@/components/layout/page-header';
import { pageTitle } from '@/lib/page-title';
import { getSettingsOwner, isSettingsEditable } from '@/lib/settings/access';
import { getRuntimeSettings } from '@/lib/settings/runtime';
import { backupsNeedAttention, settingsStates } from '@/lib/settings/overview';
import { readSection } from '@/lib/settings/sections';
import { settingsExtras, settingsView } from '@/lib/settings/view';
import { runningVersion } from '@/lib/updates/version';
import { ClientMessages } from '@/i18n/client-messages';

export const dynamic = 'force-dynamic';
export const generateMetadata = pageTitle('settings', 'title');

/**
 * The settings of the platform: owners only (a simulated role in development does not count). A short list first, each line of which opens
 * its subject on this same page (`?section=`); an address that names none is the list.
 */
export default async function SettingsPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ section?: string | string[]; backup?: string | string[] }>;
}) {
  const { locale } = await params;
  const { section: rawSection, backup } = await searchParams;
  const session = await getSettingsOwner();
  if (!session) {
    redirect({ href: '/dashboard', locale });
    return null;
  }

  const t = await getTranslations('settings');
  const editable = isSettingsEditable();
  const secretsStatus = getRuntimeSettings()?.secretsStatus ?? 'ok';
  // Written into the image when it is built (docker/start.mjs hands it over); absent in development.
  const version = runningVersion();
  const updates = editable && <UpdateBanner enabled={getConfig().updates.check} />;
  const rejected = editable && (await checkFortyTwoCredentials()) === 'rejected';
  const asked = readSection(rawSection);
  // Read only, the backups are the one subject that can still be opened: the others are forms with nothing to write to.
  const section = editable || asked === 'backups' ? asked : null;

  if (section) {
    return (
      <ClientMessages
        of={[
          'profile.calendar.copied',
          'profile.calendar.copy',
          'saveBar',
          'secretField',
          'settings.backups.download',
          'settings.events',
          'settings.logo',
          'settings.owners',
          'settings.saved',
          'settings.staffForm',
          'settings.updates',
          'setup.address',
          'setup.campuses',
          'setup.errors',
          'setup.fortyTwo',
          'setup.identity',
          'setup.modules',
          'setup.nav',
          'updates.banner',
        ]}
      >
        <PageHeader
          title={t(`list.lines.${section}`)}
          back={{ href: '/settings', label: t('title') }}
        />
        <div className="flex max-w-3xl flex-col gap-3 sm:gap-4">
          {section === 'features' && updates}
          {section === 'connection' && rejected && <OAuthRejectedAlert />}
          {section === 'backups' ? (
            <BackupsSection
              overview={await readOverview(backupDir(), new Date())}
              notice={readBackupNotice(backup)}
              locale={locale}
              timeZone={getConfig().bde.timezone}
              told={
                channelsFor(getConfig(), 'backupFailed').length > 0 ||
                channelsFor(getConfig(), 'backupStale').length > 0
              }
            />
          ) : (
            <SettingsPanels
              sections={[section]}
              view={settingsView()}
              extras={await settingsExtras()}
              actorLogin={session.user.login}
            />
          )}
        </div>
      </ClientMessages>
    );
  }

  const installation = editable
    ? await prisma.platformSettings.findUnique({
        where: { id: 'platform' },
        select: { installedAt: true },
      })
    : null;
  const backups = await readOverview(backupDir(), new Date());
  const states = await settingsStates({ locale, backups, rejected, version });
  const duplicates = await duplicateMentionIds();
  const attention =
    rejected || secretsStatus === 'lost' || backupsNeedAttention(backups) || duplicates.length > 0;

  return (
    <ClientMessages of={['updates.banner', 'profile.calendar.copied', 'profile.calendar.copy']}>
      <PageHeader title={t('title')} />
      <p className="text-body text-muted-foreground -mt-2 mb-4 max-w-[68ch] sm:-mt-3 sm:mb-5">
        {t(!editable ? 'subtitleReadOnly' : attention ? 'subtitleAttention' : 'subtitle')}
      </p>

      <div className="flex max-w-3xl flex-col gap-3 sm:gap-4">
        {updates}
        {rejected && <OAuthRejectedAlert withLink />}
        {duplicates.length > 0 && <DuplicateIdsAlert duplicates={duplicates} />}
        {secretsStatus === 'lost' && (
          <Alert variant="destructive">
            <ShieldAlert aria-hidden="true" />
            <AlertTitle>{t('secrets.lostTitle')}</AlertTitle>
            <AlertDescription>{t('secrets.lostBody')}</AlertDescription>
          </Alert>
        )}
        {secretsStatus === 'resealed' && (
          <Alert>
            <ShieldAlert aria-hidden="true" />
            <AlertTitle>{t('secrets.resealedTitle')}</AlertTitle>
            <AlertDescription>{t('secrets.resealedBody')}</AlertDescription>
          </Alert>
        )}
        {!editable && (
          <Alert>
            <FileWarning aria-hidden="true" />
            <AlertTitle>{t('readOnly.title')}</AlertTitle>
            <AlertDescription>{t('readOnly.body')}</AlertDescription>
          </Alert>
        )}

        <SettingsList
          states={
            editable
              ? states
              : {
                  notifications: states.notifications,
                  history: states.history,
                  backups: states.backups,
                }
          }
        />

        <div className="text-small text-muted-foreground flex flex-col gap-1 px-1">
          {installation && (
            <p>
              {t('since', {
                date: new Intl.DateTimeFormat(locale, { dateStyle: 'long' }).format(
                  installation.installedAt,
                ),
              })}
            </p>
          )}
          {version && <p>{t('version', { version })}</p>}
        </div>
      </div>
    </ClientMessages>
  );
}
