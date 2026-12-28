'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { Card, CardContent } from '@/components/ui/card';
import type { HomeData } from '@/lib/notifications/templates/home-data';
import { effectiveMatrix } from '@/lib/setup/notification-matrix';
import { CHANNEL_ACTIONS } from './channel-actions';
import { ChannelTiles, type OwnerChannels } from './channel-tiles';

/**
 * The channels and nothing else, for an owner who still has an id to give: their session holds no right, but the channel that asks for the id has
 * to stay within their reach.
 */
export function ChannelsOnly({ data, owner }: { data: HomeData; owner: OwnerChannels }) {
  const t = useTranslations('templates.home');
  const [configured, setConfigured] = useState(data.configured);
  return (
    <Card>
      <CardContent>
        <section aria-labelledby="where-title" className="flex flex-col gap-4">
          <h2 id="where-title" className="text-title-3">
            {t('where')}
          </h2>
          <ChannelTiles
            actions={CHANNEL_ACTIONS}
            configured={configured}
            matrix={effectiveMatrix(data.matrix, configured)}
            owner={owner}
            onChange={(channel, linked) =>
              setConfigured((current) => ({ ...current, [channel]: linked }))
            }
          />
        </section>
      </CardContent>
    </Card>
  );
}
