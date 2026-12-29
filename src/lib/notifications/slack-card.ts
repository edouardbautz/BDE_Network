import { getConfig } from '@/config';
import type { NotificationEvent } from '@/config/names';
import { channelsFor } from '@/config/schema';
import type { EmailModel } from './email-layout';
import type { SlackPayload } from './slack-blocks';
import type { NotificationMessage } from './types';

/**
 * Adds the Slack message to a notification, when (and only when) its channel is Slack: the blocks
 * cost nothing for e-mail or Discord. The plain `subject` and `body` stay, as the fallback of an adapter that cannot show blocks.
 */
export async function withSlackBlocks(
  event: NotificationEvent,
  message: Omit<NotificationMessage, 'to'>,
  build: (brand: EmailModel['brand']) => SlackPayload,
): Promise<Omit<NotificationMessage, 'to'>> {
  if (!channelsFor(getConfig(), event).includes('slack')) {
    return message;
  }

  return { ...message, slack: build({ name: getConfig().bde.name }) };
}
