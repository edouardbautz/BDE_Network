'use server';

import { revalidatePath } from 'next/cache';
import { getLocale } from 'next-intl/server';
import { staffFormSection, staffTemplateSection } from '@/config/schema';
import { z } from 'zod';
import { getConfig } from '@/config';
import { NOTIFICATION_CHANNELS } from '@/config/names';
import { getPathname } from '@/i18n/navigation';
import type { ActionTarget } from '@/lib/action-target';
import { backupNow } from '@/lib/backups/service';
import { registeredAddress } from '@/lib/public-address';
import type { ActionResult, CampusOption } from '@/app/[locale]/setup/actions';
import { ICON_MAX_BYTES, ICON_SIZES, type IconSize } from '@/lib/branding/icons';
import { LOGO_MAX_BYTES } from '@/lib/branding/image';
import {
  DEFAULT_LOGO_PATH,
  logoPathFor,
  pruneLogos,
  saveLogo as storeLogo,
} from '@/lib/branding/storage';
import { startEventReminderScheduler, stopEventReminderScheduler } from '@/lib/events/scheduler';
import type { ImportProblem, ReadField, ReadTable } from '@/lib/events/staff-import';
import { importAirtable, importGoogleForm } from '@/lib/settings/staff-import';
import { readPreviousForms, type PreviousForm } from '@/lib/settings/staff-form-history';
import { isSettingsEditable, requireSettingsManager } from '@/lib/settings/access';
import { applicationToken } from '@/lib/settings/fortytwo-token';
import { setting } from '@/lib/settings/runtime';
import {
  savedNotifications,
  updateSettings,
  type SettingsChange,
  type SettingsResult,
} from '@/lib/settings/update';
import {
  checkLogin,
  listCampuses,
  realFetch,
  realSleep,
  verifyCredentials,
} from '@/lib/setup/fortytwo';
import { parseChannelForTest } from '@/lib/setup/notifications';
import { sendTestMessage } from '@/lib/setup/notify-test';
import {
  redirectUrl,
  validateAddress,
  validateClientId,
  validateClientSecret,
  validateDiscordWebhook,
  validateEmail,
  validateLogin,
  validateSlackWebhook,
} from '@/lib/setup/validate';

/**
 * The server side of the settings page: one action per form. The forms are the installer's (`components/setup`),
 * so these answer the way the installer's actions do (`ActionResult`, the same names), with the same codes.
 *
 * Every one of them is an entry point of its own: it checks that the account behind the request is an OWNER (and
 * throws `Forbidden` otherwise: a crafted request, not a case the page offers), validates what it receives again,
 * and leaves the writing, the audit entry and the loading of the new settings to `updateSettings`.
 */

const text = z.string().max(500);

const failure = (
  code: string,
  extra: { field?: string; detail?: string } = {},
): { ok: false; code: string; field?: string; detail?: string } => ({ ok: false, code, ...extra });

/** The owner, or a "read only" answer when the settings are still in the files. */
async function owner() {
  const session = await requireSettingsManager();
  return isSettingsEditable()
    ? { actor: { login: session.user.login, id: session.user.id } }
    : null;
}

const readOnly = failure('readOnly');

function answer<T extends object = object>(result: SettingsResult, extra?: T): ActionResult<T> {
  if (!result.ok) {
    return failure(result.code, {
      ...(result.field && { field: result.field }),
      ...(result.detail && { detail: result.detail }),
    });
  }
  // What the layout shows (the name, the colour, the menu) comes from the settings too.
  revalidatePath('/', 'layout');
  return { ok: true, ...(extra ?? ({} as T)) };
}

async function change<T extends object = object>(
  change: SettingsChange,
  extra?: T,
): Promise<ActionResult<T>> {
  const context = await owner();
  if (!context) return readOnly;
  return answer(await updateSettings(change, context.actor), extra);
}

// ---------------------------------------------------------------------------------------------

const identitySchema = z.object({
  name: text,
  accentColor: text,
  messageLocale: z.string().max(10),
  contactEmail: text.optional(),
});

export async function saveIdentity(input: unknown): Promise<ActionResult> {
  await requireSettingsManager();
  const parsed = identitySchema.safeParse(input);
  if (!parsed.success) return failure('invalid');
  return change({ section: 'identity', ...parsed.data });
}

// ---------------------------------------------------------------------------------------------
// The logo: an image the owner sends. Checked on its bytes (`branding/image`), stored in the `uploads` volume, and
// only then pointed to by the settings.

export async function saveLogo(formData: FormData): Promise<ActionResult> {
  await requireSettingsManager();
  const file = formData instanceof FormData ? formData.get('logo') : null;
  if (!(file instanceof File)) return failure('invalid');
  // Said before the file is read: a large one is refused without being held in memory.
  if (file.size > LOGO_MAX_BYTES) return failure('logoTooBig', { field: 'logo' });

  const context = await owner();
  if (!context) return readOnly;

  // The icons the owner's browser drew from the logo (see `branding/icons.ts`): each is checked by the store, and a missing or wrong one
  // only means the logo itself is used for that size.
  const icons: Partial<Record<IconSize, Uint8Array>> = {};
  for (const size of ICON_SIZES) {
    const icon = formData.get(`icon-${size}`);
    if (icon instanceof File && icon.size > 0 && icon.size <= ICON_MAX_BYTES) {
      icons[size] = new Uint8Array(await icon.arrayBuffer());
    }
  }

  const stored = await storeLogo(new Uint8Array(await file.arrayBuffer()), icons);
  if (!stored.ok) return failure(stored.code, { field: 'logo' });

  const result = await updateSettings(
    { section: 'logo', logoPath: logoPathFor(stored.version) },
    context.actor,
  );
  if (result.ok) await pruneLogos(stored.version);
  return answer(result);
}

/** Back to the logo that comes with the platform. */
export async function removeLogo(): Promise<ActionResult> {
  await requireSettingsManager();
  const context = await owner();
  if (!context) return readOnly;

  const result = await updateSettings(
    { section: 'logo', logoPath: DEFAULT_LOGO_PATH },
    context.actor,
  );
  if (result.ok) await pruneLogos(null);
  return answer(result);
}

// ---------------------------------------------------------------------------------------------
// The events module: its categories and the hour of the reminder

const categoriesSchema = z.object({
  categories: z
    .array(z.object({ key: z.string().max(60).optional(), label: text, color: z.string().max(20) }))
    .max(60),
  reminderHour: z.number(),
  intraPublication: z.boolean().optional(),
  reassign: z.record(z.string().max(60), z.string().max(60)).optional(),
});

export async function saveEvents(input: unknown): Promise<ActionResult> {
  await requireSettingsManager();
  const parsed = categoriesSchema.safeParse(input);
  if (!parsed.success) return failure('invalid');
  return change({ section: 'events', ...parsed.data });
}

const staffFormSchema = z.object({
  delivery: z.enum(['platform', 'form']),
  /** Null: what is saved stays, for the day the BDE comes back to it. */
  form: staffFormSection.nullable(),
  /** Null: the fields did not change. */
  template: staffTemplateSection.nullable().default(null),
});

/** How the staff receives the events, what it asks, and its own form. */
export async function saveStaffForm(input: unknown): Promise<ActionResult> {
  await requireSettingsManager();
  const parsed = staffFormSchema.safeParse(input);
  if (!parsed.success) return failure('staffFormInvalid');
  return change({ section: 'staff-form', ...parsed.data });
}

/** The questions of a public Google form, for the page to propose. Nothing is saved. */
export async function readGoogleQuestions(
  address: unknown,
): Promise<{ ok: true; url: string; fields: ReadField[] } | { ok: false; problem: ImportProblem }> {
  await requireSettingsManager();
  const parsed = z.string().max(500).safeParse(address);
  const read = await importGoogleForm(parsed.success ? parsed.data : '');
  return typeof read === 'string' ? { ok: false, problem: read } : { ok: true, ...read };
}

/** The tables of an Airtable base, with a token that is used for this and forgotten. Nothing is saved. */
export async function readAirtableTables(
  address: unknown,
  token: unknown,
): Promise<{ ok: true; tables: ReadTable[] } | { ok: false; problem: ImportProblem }> {
  await requireSettingsManager();
  const parsed = z
    .object({ address: z.string().max(500), token: z.string().max(300) })
    .safeParse({ address, token });
  const read = parsed.success
    ? await importAirtable(parsed.data.address, parsed.data.token)
    : ('address' as const);
  return Array.isArray(read) ? { ok: true, tables: read } : { ok: false, problem: read };
}

/** The forms that were replaced, the latest first: the history of the settings keeps each. */
export async function previousStaffForms(): Promise<PreviousForm[]> {
  await requireSettingsManager();
  return readPreviousForms();
}

// ---------------------------------------------------------------------------------------------

const addressSchema = z.object({ address: text, acceptInsecure: z.boolean().optional() });

export async function saveAddress(
  input: unknown,
): Promise<ActionResult<{ url: string; redirectUrl: string }>> {
  await requireSettingsManager();
  const parsed = addressSchema.safeParse(input);
  if (!parsed.success) return failure('invalid');
  const address = validateAddress(parsed.data.address);
  if (!address.ok) return failure(address.error, { field: 'address' });
  return change(
    {
      section: 'address',
      address: parsed.data.address,
      acceptInsecure: parsed.data.acceptInsecure,
    },
    { url: address.value.url, redirectUrl: redirectUrl(address.value.url) },
  );
}

// ---------------------------------------------------------------------------------------------
// The 42 application: asked to 42 BEFORE it is saved, because a wrong pair would lock everybody out.

const credentialsSchema = z.object({ clientId: text, clientSecret: text });

function credentialsOf(input: unknown) {
  const parsed = credentialsSchema.safeParse(input);
  if (!parsed.success) return failure('invalid');
  const id = validateClientId(parsed.data.clientId);
  if (!id.ok) return failure(id.error, { field: 'clientId' });
  // Blank: the saved secret, which the page never gets.
  const typed = parsed.data.clientSecret.trim();
  const saved = setting('FORTYTWO_CLIENT_SECRET');
  const secret =
    typed === '' && saved ? { ok: true as const, value: saved } : validateClientSecret(typed);
  if (!secret.ok) return failure(secret.error, { field: 'clientSecret' });
  return {
    ok: true as const,
    clientId: id.value,
    clientSecret: secret.value,
    typed: parsed.data.clientSecret,
  };
}

export async function verifyFortyTwo(input: unknown): Promise<ActionResult> {
  await requireSettingsManager();
  const credentials = credentialsOf(input);
  if (!credentials.ok) return credentials;

  const check = await verifyCredentials(realFetch, credentials.clientId, credentials.clientSecret);
  if (!check.ok) {
    if (check.reason === 'invalid') return failure('invalidCredentials', { field: 'clientSecret' });
    if (check.reason === 'rate-limited') return failure('rateLimited');
    return failure('network', {
      detail: check.reason === 'network' ? check.detail : `HTTP ${check.status}`,
    });
  }
  return change({
    section: 'oauth',
    clientId: credentials.clientId,
    clientSecret: credentials.typed,
  });
}

/** 42 cannot be reached from here: the owner saves without the check, knowing a wrong pair would lock the sign-in. */
export async function skipFortyTwoVerification(input: unknown): Promise<ActionResult> {
  await requireSettingsManager();
  const credentials = credentialsOf(input);
  if (!credentials.ok) return credentials;
  return change({
    section: 'oauth',
    clientId: credentials.clientId,
    clientSecret: credentials.typed,
  });
}

// ---------------------------------------------------------------------------------------------

export async function loadCampuses(): Promise<ActionResult<{ campuses: CampusOption[] | null }>> {
  await requireSettingsManager();
  const token = await applicationToken();
  const list = token ? await listCampuses(realFetch, token, realSleep) : null;
  return {
    ok: true,
    campuses: list
      ? list.map(({ name, country, timeZone }) => ({ name, country, timeZone }))
      : null,
  };
}

const campusesSchema = z.object({
  campuses: z.array(text).max(200),
  mainCampus: text,
  timezone: text,
});

export async function saveCampuses(input: unknown): Promise<ActionResult> {
  await requireSettingsManager();
  const parsed = campusesSchema.safeParse(input);
  if (!parsed.success) return failure('invalid');
  return change({ section: 'campuses', ...parsed.data });
}

// ---------------------------------------------------------------------------------------------
// The owners

const loginSchema = z.object({ login: text, acceptUnverified: z.boolean().optional() });

/** Whether a login exists on the intra, before the owner confirms making it an owner. */
export async function checkOwner(
  input: unknown,
): Promise<ActionResult<{ login: string; status: 'exists' | 'unknown' }>> {
  await requireSettingsManager();
  const parsed = loginSchema.safeParse(input);
  if (!parsed.success) return failure('invalid');
  const login = validateLogin(parsed.data.login);
  if (!login.ok) return failure(login.error, { field: 'login' });

  const token = await applicationToken();
  if (!token) return { ok: true, login: login.value, status: 'unknown' };
  const status = await checkLogin(realFetch, token, login.value, realSleep);
  if (status === 'missing') return failure('loginMissing', { field: 'login' });
  return { ok: true, login: login.value, status: status === 'exists' ? 'exists' : 'unknown' };
}

export async function addOwner(input: unknown): Promise<ActionResult> {
  await requireSettingsManager();
  const parsed = loginSchema.safeParse(input);
  if (!parsed.success) return failure('invalid');
  const login = validateLogin(parsed.data.login);
  if (!login.ok) return failure(login.error, { field: 'login' });

  // Asked again here, not trusted from the page: a wrong login can never sign in, and the owner who adds it
  // thinks somebody has all the rights.
  const token = await applicationToken();
  if (token) {
    const status = await checkLogin(realFetch, token, login.value, realSleep);
    if (status === 'missing') return failure('loginMissing', { field: 'login' });
    if (status === 'unknown' && !parsed.data.acceptUnverified) {
      return failure('loginUnverified', { field: 'login' });
    }
  } else if (!parsed.data.acceptUnverified) {
    return failure('loginUnverified', { field: 'login' });
  }
  return change({ section: 'owner-add', login: login.value });
}

export async function removeOwner(input: unknown): Promise<ActionResult> {
  await requireSettingsManager();
  const parsed = loginSchema.safeParse(input);
  if (!parsed.success) return failure('invalid');
  return change({ section: 'owner-remove', login: parsed.data.login });
}

// ---------------------------------------------------------------------------------------------

const modulesSchema = z.object({ events: z.boolean() });

export async function saveModules(input: unknown): Promise<ActionResult> {
  await requireSettingsManager();
  const parsed = modulesSchema.safeParse(input);
  if (!parsed.success) return failure('invalid');
  const result = await change({ section: 'modules', events: parsed.data.events });
  // The reminders of the events module start now, or stop with it.
  if (result.ok) {
    if (parsed.data.events) startEventReminderScheduler();
    else stopEventReminderScheduler();
  }
  return result;
}

const updatesSchema = z.object({ check: z.boolean() });

/** Whether the owners are told when a newer version is published (a request to GitHub, see lib/updates). */
export async function saveUpdates(input: unknown): Promise<ActionResult> {
  await requireSettingsManager();
  const parsed = updatesSchema.safeParse(input);
  if (!parsed.success) return failure('invalid');
  return change({ section: 'updates', check: parsed.data.check });
}

export async function saveNotifications(input: unknown): Promise<ActionResult> {
  await requireSettingsManager();
  return change({ section: 'notifications', notifications: input });
}

const testSchema = z.object({
  locale: z.enum(['fr', 'en']),
  channel: z.enum(NOTIFICATION_CHANNELS),
  to: text.optional(),
});

/**
 * One test message through ONE channel, with what was typed (or saved) for it: the same card or e-mail as a real notification,
 * with an invented event, so the owner sees how it looks. The other channels are not touched.
 */
export async function testNotification(
  notifications: unknown,
  input: unknown,
): Promise<ActionResult> {
  await requireSettingsManager();
  const options = testSchema.safeParse(input);
  if (!options.success) return failure('invalid');
  const { channel, locale } = options.data;
  const parsed = parseChannelForTest(notifications, channel, savedNotifications(currentValues()));
  if (!parsed.ok) return failure(parsed.code, parsed.field ? { field: parsed.field } : {});

  let to: string | undefined;
  if (channel === 'email') {
    const address = validateEmail(options.data.to ?? '');
    if (!address.ok) return failure('email', { field: 'testTo' });
    to = address.value;
  }
  const { bde } = getConfig();
  const result = await sendTestMessage(
    channel,
    parsed.value,
    {
      name: bde.name,
      locale,
      timeZone: bde.timezone,
      accent: bde.accentColor,
      appUrl: registeredAddress(),
      installed: true,
    },
    to,
  );
  return result.ok ? { ok: true } : failure('testFailed', { detail: result.detail });
}

// ---------------------------------------------------------------------------------------------
// The room of the school's staff: one webhook of its own for Discord and one for Slack

const staffChannelSchema = z.object({
  discordWebhook: text,
  slackWebhook: text,
  removeDiscord: z.boolean().optional(),
  removeSlack: z.boolean().optional(),
});

export async function saveStaffChannel(input: unknown): Promise<ActionResult> {
  await requireSettingsManager();
  const parsed = staffChannelSchema.safeParse(input);
  if (!parsed.success) return failure('invalid');
  return change({ section: 'staff-channel', ...parsed.data });
}

const staffTestSchema = z.object({
  locale: z.enum(['fr', 'en']),
  channel: z.enum(['discord', 'slack']),
  /** Typed in the page; blank tests the saved one. */
  webhook: text.optional(),
});

/** One test message to the staff room, to what was typed or, blank, to what is saved: the same message as the BDE's channels send. */
export async function testStaffChannel(input: unknown): Promise<ActionResult> {
  await requireSettingsManager();
  const options = staffTestSchema.safeParse(input);
  if (!options.success) return failure('invalid');
  const { channel, locale } = options.data;

  const typed = (options.data.webhook ?? '').trim();
  const saved = setting(
    channel === 'discord' ? 'DISCORD_STAFF_WEBHOOK_URL' : 'SLACK_STAFF_WEBHOOK_URL',
  );
  let address = saved;
  if (typed !== '') {
    const checked = (channel === 'discord' ? validateDiscordWebhook : validateSlackWebhook)(typed);
    if (!checked.ok) return failure(checked.error, { field: 'webhook' });
    address = checked.value;
  }
  if (!address) return failure('invalid');

  const { bde } = getConfig();
  const result = await sendTestMessage(
    channel,
    channel === 'discord' ? { discordWebhook: address } : { slackWebhook: address },
    {
      name: bde.name,
      locale,
      timeZone: bde.timezone,
      accent: bde.accentColor,
      appUrl: registeredAddress(),
      installed: true,
    },
  );
  return result.ok ? { ok: true } : failure('testFailed', { detail: result.detail });
}

function currentValues() {
  const values: Record<string, string> = {};
  for (const key of [
    'DISCORD_WEBHOOK_URL',
    'SLACK_WEBHOOK_URL',
    'SMTP_HOST',
    'SMTP_PORT',
    'SMTP_USER',
    'SMTP_PASSWORD',
    'SMTP_FROM',
  ] as const) {
    const value = setting(key);
    if (value) values[key] = value;
  }
  return values;
}

/**
 * "Back up now": the same backup as the nightly one, made while the owner waits (seconds for a BDE), then the page is loaded again
 * with what came of it in `?section=backups&backup=` (a closed list, `lib/backups/notice.ts`): the list and the last backup are the real ones, not a guess
 * of the browser (rule 2 of "Navigation": the action answers the address to load).
 */
export async function runBackupNow(): Promise<ActionTarget> {
  const session = await requireSettingsManager();
  const backup = await backupNow({ login: session.user.login, id: session.user.id });
  return {
    href: getPathname({
      href: { pathname: '/settings', query: { section: 'backups', backup } },
      locale: await getLocale(),
    }),
  };
}
