import { getTranslations } from 'next-intl/server';
import type { LineId, LineState } from '@/components/settings/settings-list';
import { getConfig } from '@/config';
import { EVENTS_MODULE_KEY, NOTIFICATION_EVENTS } from '@/config/names';
import { channelsFor } from '@/config/schema';
import type { BackupOverview } from '@/lib/backups/list';
import { staffTemplate } from '@/lib/events/intra-config';
import { prisma } from '@/lib/prisma';
import { registeredAddress } from '@/lib/public-address';
import { setting } from './runtime';

const CHANNELS = [
  ['DISCORD_WEBHOOK_URL', 'Discord'],
  ['SLACK_WEBHOOK_URL', 'Slack'],
  ['SMTP_HOST', 'e-mail'],
] as const;

const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** Whether the backups need somebody: the folder, the last attempt, or two days with none. */
export const backupsNeedAttention = (overview: BackupOverview): boolean =>
  overview.stale || overview.lastFailure !== null || Boolean(overview.folder.problem);

/** What each line of the settings says today. Nothing secret: a name, a number, a host. */
export async function settingsStates({
  locale,
  backups,
  rejected,
  version,
}: {
  locale: string;
  backups: BackupOverview;
  /** 42 refuses the identifiers of the application: nobody new can sign in. */
  rejected: boolean;
  version: string | null;
}): Promise<Record<Exclude<LineId, 'staff'>, LineState> & { staff?: LineState }> {
  const t = await getTranslations('settings.list.states');
  const config = getConfig();
  const and = new Intl.ListFormat(locale, { type: 'conjunction' });

  const accounts = await prisma.user.findMany({
    where: { login: { in: config.auth.owners } },
    select: { login: true, fullName: true },
  });
  const nameOf = new Map(accounts.map((account) => [account.login, account.fullName]));

  const linked = CHANNELS.filter(([key]) => setting(key)).map(([, name]) => name);
  const sent = NOTIFICATION_EVENTS.filter((event) => channelsFor(config, event).length > 0).length;
  const events = config.modules.enabled.includes(EVENTS_MODULE_KEY) ? config.events : undefined;
  const address = registeredAddress();
  const attention = backupsNeedAttention(backups);

  return {
    identity: { detail: config.bde.name },
    events: {
      detail: events
        ? t('events', { count: events.categories.length, hour: events.reminderHour })
        : t('eventsOff'),
    },
    // without the publication there is no staff to ask anything
    ...(events?.intraPublication && {
      staff: {
        detail: t(events.staffDelivery === 'form' ? 'staffForm' : 'staff', {
          count: staffTemplate().fields.length,
        }),
      },
    }),
    notifications: {
      detail:
        linked.length > 0
          ? t('notifications', { channels: capitalize(and.format(linked)), count: sent })
          : t('notificationsNone'),
    },
    owners: { detail: config.auth.owners.map((login) => nameOf.get(login) ?? login).join(', ') },
    campuses: { detail: config.auth.allowedCampuses.join(', ') || t('campusesAll') },
    history: { detail: t('history') },
    backups: {
      detail: backups.last
        ? t('backups', {
            date: new Intl.DateTimeFormat(locale, {
              dateStyle: 'long',
              timeStyle: 'short',
              timeZone: config.bde.timezone,
            }).format(backups.last.at),
          })
        : t('backupsNone'),
      ...(attention
        ? { health: 'attention' as const }
        : backups.last
          ? { health: 'ok' as const }
          : {}),
    },
    connection: {
      detail: address ? new URL(address).host : t('addressNone'),
      ...(rejected ? { health: 'attention' as const } : {}),
    },
    features: { detail: version ? t('features', { version }) : t('featuresNoVersion') },
  };
}
