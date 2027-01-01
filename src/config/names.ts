// The names the configuration is made of (channels, notifications, modules), and the default colour, alone, like locales.ts: the pages that only
// need to know them (the notifications, the settings, the roles) must not load the schema, which brings Zod with it (25 KiB on the wire).

/** The channels a notification can go through, in the order the tables and the files write them. */
export const NOTIFICATION_CHANNELS = ['discord', 'slack', 'email'] as const;

/**
 * The notifications about the publication of the events on the intra (only while `events.intraPublication` is on): the first three tell
 * the school's staff, the last two tell the author of the event and the BDE's room.
 */
export const INTRA_NOTIFICATION_EVENTS = [
  'intraRequested',
  'intraChanged',
  'intraCancelled',
  'intraPublished',
  'intraRefused',
] as const;

/**
 * The notification about an event the staff has not received yet, for the people who send them (only while the staff receives the events
 * through its own form, `events.staffDelivery`).
 */
export const STAFF_FORM_NOTIFICATION_EVENTS = ['intraReminder'] as const;

/**
 * The notifications about the backups, for the owners: the nightly backup failed, or none has succeeded for two days. They exist whatever
 * the modules, and a page drawn before they existed does not know them (what is saved for them is kept).
 */
export const BACKUP_NOTIFICATION_EVENTS = ['backupFailed', 'backupStale'] as const;

/**
 * Notification events wired at this stage of the project. Business modules
 * (events, finances, meetings...) will add their own keys here as they land.
 */
export const NOTIFICATION_EVENTS = [
  'memberPending',
  'memberApproved',
  'memberRemoved',
  'eventConfirmed',
  'eventReminder',
  'eventProposed',
  'eventApproved',
  'eventRefused',
  ...INTRA_NOTIFICATION_EVENTS,
  ...STAFF_FORM_NOTIFICATION_EVENTS,
  ...BACKUP_NOTIFICATION_EVENTS,
] as const;

/** Module keys that ship with the platform. `modules.enabled` is free-form on
 * purpose (forks may add their own), but the built-in ones are referenced by
 * key from the config validation below. */
export const EVENTS_MODULE_KEY = 'events';

/** The modules this version ships. A fork that adds its own module adds its key here, which is
 * what keeps a typo in `modules.enabled` from passing unnoticed (see config/env.ts). */
export const KNOWN_MODULE_KEYS: readonly string[] = [EVENTS_MODULE_KEY];

/**
 * The accent of a platform nobody has chosen one for: the installer proposes it, the example configuration writes it. A platform
 * that already has a colour keeps it (the configuration and the settings always carry one).
 */
export const DEFAULT_ACCENT = '#2F5BEA';

export type NotificationChannel = (typeof NOTIFICATION_CHANNELS)[number];
export type NotificationEvent = (typeof NOTIFICATION_EVENTS)[number];

/** The notifications that answer one person, by e-mail, and never go to a chat room (see `channelsFor`). */
export const PERSONAL_NOTIFICATIONS = ['eventApproved', 'eventRefused'] as const;

export const isPersonal = (event: NotificationEvent): boolean =>
  (PERSONAL_NOTIFICATIONS as readonly string[]).includes(event);
