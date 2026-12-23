import type { Page } from '@playwright/test';
import { Client } from 'pg';
import { NOTIFICATION_EVENTS, type NotificationChannel } from '@/config/schema';
import { callAction, locate, readManifest } from '../access/actions-run';
import { platformFromEnvironment } from '../access/http';

/**
 * The channels of the platform, for the journeys that need one. The page links a channel only once a message went through, which no made-up
 * address allows: so they are set with the action the page calls, by the owner, as the page would after its test.
 */

export const DISCORD_WEBHOOK = 'https://discord.com/api/webhooks/123456789/qa-browsers-secret';
export const SLACK_WEBHOOK = 'https://hooks.slack.com/services/T123/B456/qabrowsers';

type Event = (typeof NOTIFICATION_EVENTS)[number];

let action: { id: string; page: string } | undefined;

async function save(input: {
  discordWebhook?: string;
  slackWebhook?: string;
  removed?: NotificationChannel[];
  sent?: Partial<Record<Event, NotificationChannel[]>>;
}) {
  action ??= locate(readManifest(), 'settings.saveNotifications');
  const { sent = {}, ...channels } = input;
  const call = await callAction(platformFromEnvironment(), 'owner', action.id, action.page, [
    {
      matrix: Object.fromEntries(NOTIFICATION_EVENTS.map((event) => [event, sent[event] ?? []])),
      discordWebhook: '',
      slackWebhook: '',
      removed: [],
      ...channels,
    },
  ]);
  if (call.status >= 400 || !call.text.includes('"ok":true')) {
    throw new Error(`the channels were not saved: ${call.status} ${call.text.slice(-300)}`);
  }
}

export const linkChannels = (
  platforms: ReadonlyArray<'discord' | 'slack'>,
  sent?: Partial<Record<Event, NotificationChannel[]>>,
) =>
  save({
    ...(platforms.includes('discord') && { discordWebhook: DISCORD_WEBHOOK }),
    ...(platforms.includes('slack') && { slackWebhook: SLACK_WEBHOOK }),
    sent,
  });

/** The tile of a channel on the page of the notifications (each notification has a button of the same name). */
export const tile = (page: Page, name: 'Discord' | 'Slack' | 'E-mail') =>
  page
    .getByRole('region', { name: '1. Where to send' })
    .getByRole('button', { name: new RegExp(`^${name}`) });

/** The platform as it came: no channel, and nothing sent anywhere. */
export const removeChannels = () => save({ removed: ['discord', 'slack'] });

export async function sql(query: string, params: unknown[] = []) {
  const db = new Client({ connectionString: process.env.QA_DATABASE_URL });
  await db.connect();
  try {
    return (await db.query(query, params)).rows;
  } finally {
    await db.end();
  }
}

/** Neither a style nor a template of this notification: the platform's own words, whatever a journey saved. */
export async function forgetWords(type: string) {
  for (const table of ['NotificationTemplateVersion', 'NotificationTemplate']) {
    await sql(`DELETE FROM "${table}" WHERE type = $1`, [type]);
  }
  await sql(`DELETE FROM "NotificationStyleVersion"`);
  await sql(`DELETE FROM "NotificationStyle"`);
}
