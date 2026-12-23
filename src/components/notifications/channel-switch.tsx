'use client';

import { useTranslations } from 'next-intl';
import { Tabs, TabsList, TabsTab } from '@/components/ui/tabs';
import type { TemplateChannel } from '@/lib/notifications/templates/types';

/** The same order everywhere on the page. */
const ORDER: readonly TemplateChannel[] = ['discord', 'email', 'slack'];

/** Which channel the picture shows. */
export function ChannelSwitch({
  channels,
  value,
  onChange,
}: {
  channels: readonly TemplateChannel[];
  value: TemplateChannel;
  onChange: (channel: TemplateChannel) => void;
}) {
  const t = useTranslations('templates');
  if (channels.length < 2) return null;
  return (
    <Tabs value={value} onValueChange={(next) => onChange(next as TemplateChannel)}>
      <TabsList aria-label={t('preview.on')}>
        {ORDER.filter((channel) => channels.includes(channel)).map((channel) => (
          <TabsTab key={channel} value={channel}>
            {t(`channels.${channel}`)}
          </TabsTab>
        ))}
      </TabsList>
    </Tabs>
  );
}
