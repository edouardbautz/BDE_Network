import { Bell } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import { Link } from '@/i18n/navigation';

/** Where the notifications are set: a page of their own, with their channels. */
export function NotificationsLink() {
  const t = useTranslations('settings.notifications');
  return (
    <section
      aria-labelledby="settings-notifications"
      className="flex flex-wrap items-center justify-between gap-4"
    >
      <div className="min-w-0 flex-1 basis-60">
        <h2 id="settings-notifications" className="text-title-3">
          {t('title')}
        </h2>
        <p className="text-muted-foreground text-body">{t('text')}</p>
      </div>
      <Button variant="outline" nativeButton={false} render={<Link href="/notifications" />}>
        <Bell aria-hidden="true" />
        {t('open')}
      </Button>
    </section>
  );
}
