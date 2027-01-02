import '../lib/zod-config';
import { z } from 'zod';
import {
  checkStaffForm,
  STAFF_FORM_DATES,
  STAFF_FORM_MAX_REMINDER_DAYS,
  STAFF_FORM_MAX_TEXT,
  STAFF_FORM_PROVIDERS,
} from '../lib/events/staff-form';
import { upgradeStaffForm } from '../lib/events/staff-form-legacy';
import {
  ANSWER_MODES,
  checkTemplate,
  FIELD_SOURCES,
  FIELD_TYPES,
  TEMPLATE_LIMITS,
} from '../lib/events/staff-template';
import { defaultTemplate } from '../lib/events/staff-template-default';
import { SUPPORTED_LOCALES } from './locales';
import {
  DEFAULT_ACCENT,
  EVENTS_MODULE_KEY,
  isPersonal,
  NOTIFICATION_CHANNELS,
  NOTIFICATION_EVENTS,
  type NotificationChannel,
  type NotificationEvent,
} from './names';

// The names live in files that client code imports without Zod; they are still exported from here for the code that reads the configuration.
export { SUPPORTED_LOCALES, type SupportedLocale } from './locales';
export * from './names';

const hexColor = z
  .string({ error: "la couleur d'accent doit être une chaîne de caractères" })
  .regex(/^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/, {
    message: 'doit être une couleur hexadécimale valide, par exemple "#2F5BEA"',
  });

const loginSlug = z
  .string()
  .trim()
  .min(1, { message: 'ne peut pas être vide' })
  .regex(/^[a-z0-9-]+$/i, {
    message: 'doit être un login 42 valide (lettres, chiffres, tirets)',
  });

const bdeSection = z.object({
  name: z.string().trim().min(1, { message: 'le nom du BDE ne peut pas être vide' }),
  campus: z.string().trim().min(1, { message: 'le campus ne peut pas être vide' }),
  timezone: z.string().refine(
    (value) => {
      try {
        Intl.DateTimeFormat(undefined, { timeZone: value });
        return true;
      } catch {
        return false;
      }
    },
    { message: 'doit être un fuseau horaire IANA valide, par exemple "Europe/Paris"' },
  ),
  defaultLocale: z.enum(SUPPORTED_LOCALES, {
    error: () => `la langue par défaut doit être l'une de : ${SUPPORTED_LOCALES.join(', ')}`,
  }),
  accentColor: hexColor.default(DEFAULT_ACCENT),
  // Where members write about their data (privacy page). Optional: without it the page sends them
  // to an administrator or owner.
  contactEmail: z.email({ message: 'doit être une adresse e-mail valide' }).optional(),
  logoPath: z
    .string()
    .trim()
    .min(1, { message: 'le chemin du logo ne peut pas être vide' })
    .refine((value) => value.startsWith('/'), {
      message: 'doit être un chemin absolu depuis /public, par exemple "/logo.svg"',
    }),
});

const authSection = z.object({
  owners: z
    .array(loginSlug)
    .min(1, { message: 'la liste "owners" doit contenir au moins un login 42' }),
  // Une liste vide signifie "aucun filtre" : tous les campus sont autorisés.
  // Voir bde.config.example.yml et docs/configuration.md.
  allowedCampuses: z.array(z.string().trim().min(1)),
});

const modulesSection = z.object({
  enabled: z.array(z.string().trim().min(1)).default([]),
});

/**
 * What a notification is sent through is a LIST of channels (none, one, or several at once). Before 1.5.0 it was one channel,
 * "none" meant nothing: those values are read as they were meant (`'discord'` is `['discord']`, `'none'` is `[]`, a key left
 * out is `[]`), so a `bde.config.yml` and the settings already stored keep their meaning without being edited. A list is
 * written once, in the order of `NOTIFICATION_CHANNELS`, each channel at most once.
 */
function readChannels(value: unknown): unknown {
  if (value === undefined || value === null || value === 'none') return [];
  if (typeof value === 'string') return [value];
  return value;
}

const readNotifications = (value: unknown): unknown => {
  const given =
    typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : {};
  return Object.fromEntries(
    NOTIFICATION_EVENTS.map((event) => [event, readChannels(given[event])]),
  );
};

const notificationChannels = (event: (typeof NOTIFICATION_EVENTS)[number]) =>
  z
    .array(
      z.enum(NOTIFICATION_CHANNELS, {
        error: () =>
          `les canaux choisis pour "${event}" doivent être parmi : ${NOTIFICATION_CHANNELS.join(', ')} (ou "none" pour aucun)`,
      }),
      {
        error: () =>
          `les canaux choisis pour "${event}" doivent être une liste (ou "none" pour aucun)`,
      },
    )
    .transform((channels) => NOTIFICATION_CHANNELS.filter((channel) => channels.includes(channel)));

// Every notification defaults to nothing: a BDE that has not set up e-mail, Discord or Slack
// (most, at first) writes nothing, and an older bde.config.yml keeps validating without edits.
const notificationsSection = z.preprocess(
  readNotifications,
  z.object({
    memberPending: notificationChannels('memberPending'),
    memberApproved: notificationChannels('memberApproved'),
    memberRemoved: notificationChannels('memberRemoved'),
    eventConfirmed: notificationChannels('eventConfirmed'),
    eventReminder: notificationChannels('eventReminder'),
    eventProposed: notificationChannels('eventProposed'),
    eventApproved: notificationChannels('eventApproved'),
    eventRefused: notificationChannels('eventRefused'),
    intraRequested: notificationChannels('intraRequested'),
    intraChanged: notificationChannels('intraChanged'),
    intraCancelled: notificationChannels('intraCancelled'),
    intraPublished: notificationChannels('intraPublished'),
    intraRefused: notificationChannels('intraRefused'),
    backupFailed: notificationChannels('backupFailed'),
    backupStale: notificationChannels('backupStale'),
    intraReminder: notificationChannels('intraReminder'),
  }),
);

const updatesSection = z.object({
  // Whether the owners are told when a newer version of the platform is published (a request to GitHub that
  // carries nothing of the BDE: see docs/en/configuration.md). On by default; absent means on.
  check: z.boolean().default(true),
});

const categoryKey = z
  .string()
  .trim()
  .min(1, { message: 'ne peut pas être vide' })
  .regex(/^[a-z0-9-]+$/, {
    message: 'doit contenir uniquement des minuscules, chiffres et tirets (ex. "soiree")',
  });

const eventCategory = z.object({
  key: categoryKey,
  label: z.string().trim().min(1, { message: 'le libellé de la catégorie ne peut pas être vide' }),
  color: hexColor,
});

const formText = z.string().trim().max(STAFF_FORM_MAX_TEXT);

/** The staff's own form (Airtable, Google Forms...): how the platform opens it already filled. It never sends it. */
export const staffFormSection = z.object({
  url: z.string().trim(),
  provider: z.enum(STAFF_FORM_PROVIDERS),
  dates: z.enum(STAFF_FORM_DATES).default('iso'),
  yes: formText,
  no: formText,
  series: z.enum(['series', 'date']).default('series'),
  reminderDays: z.number().int().min(0).max(STAFF_FORM_MAX_REMINDER_DAYS).default(7),
});

const templateField = z.strictObject({
  id: z.string(),
  label: z.string(),
  type: z.enum(FIELD_TYPES),
  required: z.boolean(),
  help: z.string().optional(),
  options: z
    .array(
      z.strictObject({
        id: z.string(),
        label: z.string(),
        externalName: z.string().optional(),
      }),
    )
    .max(TEMPLATE_LIMITS.options)
    .optional(),
  format: z.enum(['login', 'list']).optional(),
  min: z.number().optional(),
  max: z.number().optional(),
  answer: z.enum(ANSWER_MODES),
  source: z.enum(FIELD_SOURCES).optional(),
  value: z.union([z.string(), z.number(), z.boolean(), z.array(z.string())]).optional(),
  externalName: z.string().optional(),
  externalAlways: z.boolean().optional(),
});

/** What the staff asks for each event, as the owners wrote it (`lib/events/staff-template.ts` holds the rules). */
export const staffTemplateSection = z
  .strictObject({ fields: z.array(templateField).max(TEMPLATE_LIMITS.fields) })
  .superRefine((template, ctx) => {
    const wrong = checkTemplate(template);
    if (wrong) {
      ctx.addIssue({
        code: 'custom',
        path: ['fields'],
        params: wrong,
        message: `le formulaire pour le staff ne peut pas être utilisé (${wrong.problem}${wrong.field ? `, champ ${wrong.field}` : ''})`,
      });
    }
  });

const eventsSection = z.object({
  categories: z
    .array(eventCategory)
    .min(1, { message: "définissez au moins une catégorie d'événement" })
    .refine((categories) => new Set(categories.map((c) => c.key)).size === categories.length, {
      message: 'chaque catégorie doit avoir une clé (key) unique',
    }),
  // Heure locale (fuseau de bde.timezone) à laquelle part le rappel de la veille.
  reminderHour: z
    .number({ error: "l'heure du rappel doit être un nombre entier entre 0 et 23" })
    .int()
    .min(0)
    .max(23)
    .default(18),
  // The platform publishes the events on the intra 42 through the school's staff: every event then carries the fields of
  // the intra's form, and confirming one asks the staff to publish it. Off unless the BDE turns it on.
  intraPublication: z.boolean().default(false),
  // How the staff receives them: on the platform (it has accounts and answers the requests), or through a form of its own that a member
  // opens already filled and sends.
  staffDelivery: z.enum(['platform', 'form']).default('platform'),
  staffForm: staffFormSection.optional(),
  // What the staff asks for each event. Without one, the form every platform starts from (`defaultTemplate`).
  form: staffTemplateSection.optional(),
});

const configObject = z
  .object({
    bde: bdeSection,
    auth: authSection,
    modules: modulesSection,
    events: eventsSection.optional(),
    // The whole section is optional too: absent means every notification is off.
    notifications: notificationsSection,
    updates: updatesSection.prefault({}),
  })
  .superRefine((config, ctx) => {
    if (config.modules.enabled.includes(EVENTS_MODULE_KEY) && !config.events) {
      ctx.addIssue({
        code: 'custom',
        path: ['events'],
        message: 'ce champ est requis quand le module "events" est activé (voir categories)',
      });
    }
    if (config.events?.staffDelivery === 'form') {
      const { staffForm, form } = config.events;
      const problem = staffForm
        ? checkStaffForm(staffForm, form ?? defaultTemplate(config.bde.defaultLocale))
        : 'missing';
      if (problem) {
        ctx.addIssue({
          code: 'custom',
          path: ['events', 'staffForm'],
          message: `le formulaire du staff est incomplet ou son adresse n'est pas une adresse https (${problem})`,
        });
      }
    }
  });

/** A configuration written by an older version is read in today's shape first. */
export const bdeConfigSchema = z.preprocess(upgradeStaffForm, configObject);

export type BdeConfig = z.infer<typeof bdeConfigSchema>;
export type EventCategory = z.infer<typeof eventCategory>;

/**
 * The channels a notification really goes through: what the configuration lists, except that
 * - the e-mail of `memberRemoved` is never sent (the person removed is not written to; an older configuration could list it, and it
 *   stayed without effect);
 * - the answer to a proposal (`eventApproved`, `eventRefused`) is personal: it goes to its author by e-mail, never to the chat room
 *   (the event is announced there once, and a refusal's reason is not for the whole board). A chat channel an older configuration lists
 *   for them is not read any more and nothing is rewritten: the page saves the list without it the next time.
 */
export function channelsFor(
  config: Pick<BdeConfig, 'notifications'>,
  event: NotificationEvent,
): NotificationChannel[] {
  return config.notifications[event].filter(
    (channel) =>
      !(event === 'memberRemoved' && channel === 'email') &&
      !(isPersonal(event) && channel !== 'email'),
  );
}
