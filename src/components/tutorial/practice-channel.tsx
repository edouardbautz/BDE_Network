'use client';

import { useState } from 'react';
import type { ChannelActions } from '@/components/notifications/channel-actions';
import { ChannelTiles, type OwnerChannels } from '@/components/notifications/channel-tiles';
import { Card, CardContent } from '@/components/ui/card';
import type { NotificationChannel } from '@/config/schema';
import type { NotificationMatrix } from '@/lib/setup/notifications';
import { practised } from '@/lib/tutorial/signal';

const NOBODY: OwnerChannels = {
  tails: { discord: null, slack: null },
  smtp: { host: '', port: '', user: '', from: '', hasPassword: false },
  idsMissing: { discord: false, slack: false },
  email: '',
};

/** They answer that all went well, and ask nobody anything. */
const PRETEND: ChannelActions = {
  testNotification: async () => ({ ok: true }),
  saveNotifications: async () => ({ ok: true, changed: false }),
  saveMentionIds: async () => ({}),
};

/** The channels, with an invented address already typed. */
export function PracticeChannel({ matrix }: { matrix: NotificationMatrix }) {
  const [linked, setLinked] = useState<NotificationChannel[]>([]);
  return (
    <Card>
      <CardContent>
        <ChannelTiles
          configured={{
            discord: linked.includes('discord'),
            slack: linked.includes('slack'),
            email: linked.includes('email'),
          }}
          matrix={matrix}
          owner={NOBODY}
          actions={PRETEND}
          example="https://example.org/exemple"
          onChange={(channel, on) => {
            setLinked((now) => (on ? [...now, channel] : now.filter((other) => other !== channel)));
            if (on) practised('channel');
          }}
        />
      </CardContent>
    </Card>
  );
}
