import { useTranslations } from 'next-intl';
import { CopyField } from '@/components/events/copy-field';
import { ClientMessages } from '@/i18n/client-messages';

/** The link that puts the events in one's own calendar, and where to paste it: on the profile, and on the training page of the tutorial. */
export function CalendarLink({ url }: { url: string }) {
  const t = useTranslations('profile.calendar');
  return (
    <>
      <ClientMessages of={['profile.calendar.copied', 'profile.calendar.copy']}>
        <CopyField id="calendar-feed-url" value={url} label={t('linkLabel')} />
      </ClientMessages>
      <ul className="text-muted-foreground list-disc space-y-1 pl-5 text-body">
        <li>{t('google')}</li>
        <li>{t('outlook')}</li>
        <li>{t('apple')}</li>
      </ul>
    </>
  );
}
