import { getConfig } from '@/config';
import { mailLogo } from '@/lib/branding/message-logo';
import { registeredAddress } from '@/lib/public-address';
import { setting } from '@/lib/settings/runtime';
import { describeSendError } from '@/lib/setup/notify-test';
import { notify } from '..';
import { LOGO_IN_MAIL } from '../email-layout';
import { webhookOf } from '../rooms';
import { neutralizeForDiscord, neutralizeForSlack } from '../sanitize';
import { attachmentUrl, discordSender, resolveLogoUrl } from '../sender';
import { getNotificationTranslate } from '../translate';
import type { NotificationMessage } from '../types';
import { EXAMPLE_PEOPLE, GROUPS_OF, MENTION_GROUPS } from './mention-groups';
import { peopleOf } from './mention-people';
import {
  directoryKey,
  mentionsIn,
  type MentionDirectory,
  type MentionPeople,
  type TrustedText,
} from './mentions';
import { composeDrafts, TESTER, testMentions, type Drafts } from './compose';
import { STAFF_TYPES } from './kinds';
import { renderPreview, type PreviewOptions } from './preview';
import type { TemplateIssue } from './schema';
import { loadMentions } from './store';
import { validateStyle } from './style';
import { withStyle } from './style-store';
import type { TemplateChannel, TemplateContent, TemplateType } from './types';

/**
 * The test of a template: the notification of a type, drawn with an example **as it is on the editor's screen** (saved or not), sent
 * through the channel the BDE set up, so the person sees on the real platform how it will look. Not part of anything real: it says
 * it is a test, uses example data, and does not notify anybody unless the person asks for the mentions to be live.
 *
 * - **A test is rate limited** (one for a channel every ten seconds): a mention-rich template must not be a way to flood a channel.
 * - **A test mentions only the person who asks**, by the id of their profile, in the place of every mention, and says in a sentence whom
 *   the message will mention for real. Without an id it mentions nobody, and says so. The person can ask for the real mentions, after a
 *   confirmation the page asks for.
 * - What goes wrong is a code, and a short reason with no address and no secret.
 */

export const TEST_EVERY_MS = 10_000;

export type TestOutcome =
  | { ok: true }
  | {
      ok: false;
      code: 'notConfigured' | 'rateLimited' | 'invalid' | 'failed';
      detail?: string;
      retryAfterSeconds?: number;
      issues?: Array<TemplateIssue & { scope: string }>;
    };

declare global {
  var templateTestClock: Map<TemplateChannel, number> | undefined;
}

/** Kept on `globalThis` like the other guards: Next.js bundles the actions and the pages separately. */
const clock = (): Map<TemplateChannel, number> => (globalThis.templateTestClock ??= new Map());

/**
 * Whether the platform has what this channel needs to send: the webhook of the BDE's room, or, for a message that speaks to the
 * staff, the staff's own (the test goes where the real message would).
 */
export function isChannelConfigured(channel: TemplateChannel, type?: TemplateType): boolean {
  const staff = type !== undefined && STAFF_TYPES.includes(type);
  if (channel === 'discord') {
    return Boolean(setting('DISCORD_WEBHOOK_URL') || (staff && webhookOf('discord', 'staff')));
  }
  if (channel === 'slack') {
    return Boolean(setting('SLACK_WEBHOOK_URL') || (staff && webhookOf('slack', 'staff')));
  }
  return Boolean(setting('SMTP_HOST'));
}

export interface TestInput {
  type: TemplateType;
  channel: TemplateChannel;
  drafts: Drafts;
  /** The style on the screen, when it is not the saved one. */
  style?: unknown;
  /** The mentions of the template are live: they notify. */
  withMentions: boolean;
  /** Where the e-mail goes: the address of the person who asks. */
  to?: string | null;
  /** Their login: with live mentions, they are the members in charge and the author of the example. */
  login: string;
}

/** Example ids for the groups in the editor's picture: nobody is pinged by a preview. */
const examplePeople: MentionPeople = Object.fromEntries(
  MENTION_GROUPS.map((group) => [
    group,
    { discord: [EXAMPLE_PEOPLE[group].discord], slack: [EXAMPLE_PEOPLE[group].slack] },
  ]),
);

/** The context a preview is drawn in, for the browser of the person who edits: the logo is an address of the platform. */
export async function previewOptions(): Promise<PreviewOptions> {
  const { bde } = getConfig();
  const appUrl = registeredAddress();
  const logoUrl = await resolveLogoUrl(appUrl ?? undefined, bde.logoPath);
  return {
    locale: bde.defaultLocale as 'fr' | 'en',
    timeZone: bde.timezone,
    bdeName: bde.name,
    accent: bde.accentColor,
    ...(logoUrl && { logoUrl }),
    appUrl,
    people: examplePeople,
  };
}

interface SafeTest {
  template: TemplateContent | undefined;
  directory: MentionDirectory;
  /** Whom the message will mention for real, as a sentence for the channel; absent when it mentions nobody. */
  note?: string;
}

/** The template with every mention standing for the person who asks, and the sentence that says whom it will really mention. */
async function withTesterOnly(
  template: TemplateContent | undefined,
  directory: MentionDirectory,
  channel: TemplateChannel,
  login: string,
  locale: string,
): Promise<SafeTest> {
  const source = template?.above ?? '';
  if (channel === 'email' || mentionsIn(source).length === 0) return { template, directory };

  const t = await getNotificationTranslate(locale, 'templates.testMentions');
  const id = (await peopleOf(['author'], { author: login })).author?.[channel][0];
  const { above, real } = testMentions(source, directory, channel, {
    hasId: id !== undefined,
    words: ({ kind }, name) => t(`who.${kind}`, { name }),
  });
  const people = new Intl.ListFormat(locale, { type: 'conjunction' }).format(real);
  const sentence = `${t('real', { people })} ${t(id ? 'onlyYou' : 'nobody')}`;
  return {
    template: { ...template, above },
    directory: id
      ? {
          ...directory,
          [directoryKey(channel, TESTER)]: {
            platform: channel,
            kind: 'user',
            label: login,
            externalId: id,
          },
        }
      : directory,
    ...(real.length > 0 && {
      note:
        channel === 'discord'
          ? `-# ${neutralizeForDiscord(sentence)}`
          : neutralizeForSlack(sentence),
    }),
  };
}

/** The refusal of a test that comes too soon after another on the same channel, or null. */
function tooSoon(channel: TemplateChannel, now: number): TestOutcome | null {
  const last = clock().get(channel);
  if (last === undefined || now - last >= TEST_EVERY_MS) return null;
  return {
    ok: false,
    code: 'rateLimited',
    retryAfterSeconds: Math.ceil((TEST_EVERY_MS - (now - last)) / 1000),
  };
}

export async function sendTemplateTest(
  input: TestInput,
  now: number = Date.now(),
): Promise<TestOutcome> {
  const { type, channel } = input;
  if (!isChannelConfigured(channel, type) || (channel === 'email' && !input.to)) {
    return { ok: false, code: 'notConfigured' };
  }

  const early = tooSoon(channel, now);
  if (early) return early;

  const { directory } = await loadMentions();
  const composed = composeDrafts(type, channel, input.drafts, directory);
  if (!composed.ok) return { ok: false, code: 'invalid', issues: composed.issues };
  const style = input.style === undefined ? undefined : validateStyle(input.style);
  if (style && !style.ok) return { ok: false, code: 'invalid' };
  const content = await withStyle(
    type,
    channel,
    composed.template,
    style?.ok ? style.value : undefined,
  );

  // asked again: other tests may have got here while this one was being read, and only one goes
  const late = tooSoon(channel, now);
  if (late) return late;
  // from here on a test counts, whatever happens: a failing channel is not asked again at once either
  clock().set(channel, now);

  try {
    // What leaves the platform carries the logo itself, as a real message does: never the address the editor's browser shows.
    const sender = channel === 'discord' ? await discordSender() : undefined;
    const logo = channel === 'email' ? await mailLogo(getConfig().bde.logoPath) : sender?.logo;
    const options: PreviewOptions = {
      ...(await previewOptions()),
      logoUrl: logo && (channel === 'email' ? LOGO_IN_MAIL : attachmentUrl(logo)),
    };
    // The groups are the people they really stand for only when the person asked for that; the event being an example, whoever asks is its
    // author and the member in charge of it.
    let safe: SafeTest = { template: content, directory };
    options.people = {};
    if (input.withMentions) {
      const spelled = mentionsIn(content?.above ?? '').map((token) => token.kind as string);
      options.people = await peopleOf(
        GROUPS_OF[type].filter((group) => spelled.includes(group)),
        { author: input.login, assignees: [input.login] },
      );
    } else {
      safe = await withTesterOnly(content, directory, channel, input.login, options.locale);
    }
    const preview = await renderPreview(type, channel, safe.template, {
      ...options,
      mentions: safe.directory,
    });
    const test = (await getNotificationTranslate(options.locale, 'events.notifications'))(
      'embed.kind.test',
    );
    const head = `🧪 ${test}${safe.note ? `\n${safe.note}` : ''}`;

    let message: NotificationMessage;
    if (preview.channel === 'discord') {
      const above = preview.above;
      message = {
        subject: test,
        body: test,
        discord: {
          embeds: [preview.embed],
          ...(sender?.username && { username: sender.username }),
          ...(logo && { files: [logo] }),
          above: {
            text: `${head}${above ? `\n${above.text}` : ''}` as TrustedText,
            mentions: above?.mentions ?? { everyone: false, roles: [], users: [] },
          },
        },
      };
    } else if (preview.channel === 'slack') {
      message = {
        subject: test,
        body: test,
        slack: {
          ...preview.message,
          above:
            `${head}${preview.message.above ? `\n${preview.message.above}` : ''}` as TrustedText,
        },
      };
    } else {
      const subject = `[${test}] ${preview.mail.subject ?? test}`;
      message = {
        subject,
        body: preview.mail.text,
        to: input.to!,
        email: { ...preview.mail, subject, ...(logo && { logo }) },
      };
    }
    const webhookUrl = STAFF_TYPES.includes(type) ? webhookOf(channel, 'staff') : undefined;
    await (webhookUrl ? notify(channel, message, { webhookUrl }) : notify(channel, message));
    return { ok: true };
  } catch (error) {
    return { ok: false, code: 'failed', detail: describeSendError(error) };
  }
}
