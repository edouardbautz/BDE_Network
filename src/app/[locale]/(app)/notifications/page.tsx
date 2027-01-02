import { getTranslations } from 'next-intl/server';
import { PageHeader } from '@/components/layout/page-header';
import type { OwnerChannels } from '@/components/notifications/channel-tiles';
import { ChannelsOnly } from '@/components/notifications/channels-only';
import { NotificationEditor } from '@/components/notifications/notification-editor';
import { NotificationsHome } from '@/components/notifications/notifications-home';
import { StaffChannelSection } from '@/components/settings/staff-channel-section';
import { Card, CardContent } from '@/components/ui/card';
import { redirect } from '@/i18n/navigation';
import type { EffectiveSession } from '@/lib/auth/session';
import { getTemplateEditor } from '@/lib/notifications/templates/access';
import { loadEditorData } from '@/lib/notifications/templates/editor-data';
import { loadHomeData } from '@/lib/notifications/templates/home-data';
import { readNotice } from '@/lib/notifications/templates/notice';
import { isChannelConfigured } from '@/lib/notifications/templates/test-send';
import { pageTitle } from '@/lib/page-title';
import { getSettingsOwner, isSettingsEditable } from '@/lib/settings/access';
import { settingsExtras, settingsView } from '@/lib/settings/view';
import { ClientMessages } from '@/i18n/client-messages';

export const dynamic = 'force-dynamic';
export const generateMetadata = pageTitle('templates', 'page.title');

const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);

/** What an owner sees of the channels: how each address ends, never the address. */
function channelsOf(session: EffectiveSession): OwnerChannels {
  const { notifications } = settingsView();
  return {
    tails: {
      discord: notifications.discordWebhookTail ?? null,
      slack: notifications.slackWebhookTail ?? null,
    },
    smtp: { ...notifications.smtp, hasPassword: notifications.smtp.hasPassword === true },
    idsMissing: { discord: !session.user.discordUserId, slack: !session.user.slackUserId },
    email: session.user.email ?? '',
  };
}

export default async function NotificationsPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ type?: string | string[]; notice?: string | string[] }>;
}) {
  const { locale } = await params;
  // An owner who still has an id to give holds no right: the channels, one of which asks for it, are all they are shown.
  const [editor, manager] = await Promise.all([getTemplateEditor(), getSettingsOwner()]);
  if (!editor && !manager) {
    redirect({ href: '/dashboard', locale });
    return null;
  }

  const data = await loadHomeData();
  const owner = manager && isSettingsEditable() ? channelsOf(manager) : null;
  if (!editor) {
    const [t, tSettings] = await Promise.all([
      getTranslations('templates'),
      getTranslations('settings'),
    ]);
    return (
      <>
        <PageHeader
          title={t('page.title')}
          back={{ href: '/settings', label: tSettings('title') }}
        />
        {owner && (
          <ClientMessages
            of={[
              'mentionIds.errors',
              'secretField',
              'setup.errors',
              'setup.notifications',
              'templates.channels',
              'templates.home',
            ]}
          >
            <ChannelsOnly data={data} owner={owner} />
          </ClientMessages>
        )}
      </>
    );
  }

  const query = await searchParams;
  const requested = first(query.type);
  const type = data.types.find((known) => known === requested);
  const myEmail = Boolean(editor.user.email);
  if (type) {
    return (
      <ClientMessages of={['saveBar', 'templates']}>
        <NotificationEditor
          key={type}
          data={await loadEditorData(type)}
          notice={readNotice(query.notice)}
          testable={{
            discord: isChannelConfigured('discord'),
            slack: isChannelConfigured('slack'),
            email: isChannelConfigured('email') && myEmail,
          }}
        />
      </ClientMessages>
    );
  }

  const events = owner ? (await settingsExtras()).events : null;
  return (
    <ClientMessages
      of={[
        'mentionIds.errors',
        'saveBar',
        'secretField',
        'settings.saved',
        'settings.staffChannel',
        'settings.title',
        'setup.errors',
        'setup.nav',
        'setup.notifications',
        'templates',
      ]}
    >
      <NotificationsHome
        data={data}
        owner={owner}
        backToSettings={manager !== null}
        myEmail={myEmail}
        staffRoom={
          events?.intraPublication &&
          events.staffForm.delivery === 'platform' && (
            <Card>
              <CardContent>
                <StaffChannelSection
                  key={JSON.stringify(events.staffChannel)}
                  settings={events.staffChannel}
                />
              </CardContent>
            </Card>
          )
        }
      />
    </ClientMessages>
  );
}
