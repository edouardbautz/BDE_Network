import { saveMentionIds } from '@/app/[locale]/(app)/profile/actions';
import { saveNotifications, testNotification } from '@/app/[locale]/(app)/settings/actions';

/**
 * What linking or removing a channel asks of the server. Given to `ChannelTiles` by the pages of the notifications, and not imported by it: the
 * training page of the tutorial draws the same tiles with functions that ask nothing.
 */
export const CHANNEL_ACTIONS = { saveMentionIds, saveNotifications, testNotification };

export type ChannelActions = typeof CHANNEL_ACTIONS;
