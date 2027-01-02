import type { TemplateType } from './types';

/**
 * Whom a notification can mention without anybody typing an identifier: a group of accounts, worked out when the message is sent, each
 * person pinged by the Discord or Slack id they gave on their profile. Which groups a notification offers is decided here, by what the
 * notification is about: a group it has nothing to say to is not offered, and is refused when it is typed.
 *
 * - `assignees`: the members in charge of the date the message is about.
 * - `author`: whoever wrote the event. In the announcement of an event, only when it came from a proposal that somebody else validated:
 *   a person who publishes their own event has nothing to be told.
 * - `validators`, `managers`: who can validate events, who can manage members (the owners included, as for the e-mails).
 * - `staff`: the school's staff that publishes on the intra.
 * - `owners`: the owners of the platform.
 */
export const MENTION_GROUPS = [
  'assignees',
  'author',
  'validators',
  'managers',
  'staff',
  'owners',
] as const;

export type MentionGroup = (typeof MENTION_GROUPS)[number];

/** The groups each notification can mention, in the order the page lists them. The two answers to a proposal are personal e-mails. */
export const GROUPS_OF: Readonly<Record<TemplateType, readonly MentionGroup[]>> = {
  eventConfirmed: ['author', 'assignees', 'validators'],
  eventReminder: ['assignees', 'author', 'validators'],
  eventProposed: ['validators', 'assignees'],
  eventApproved: [],
  eventRefused: [],
  intraRequested: ['staff'],
  intraChanged: ['staff'],
  intraCancelled: ['staff'],
  intraPublished: ['author'],
  intraRefused: ['author'],
  intraReminder: ['validators', 'author', 'assignees'],
  memberPending: ['managers', 'owners'],
  memberApproved: ['managers', 'owners'],
  memberRemoved: ['managers', 'owners'],
  backupFailed: ['owners'],
  backupStale: ['owners'],
};

/**
 * Whom each notification concerns, as the mention the style writes. The announcement of an event is not here: it tells the author of a
 * proposal in a sentence of its own (`defaultAbove`). The arrival and the departure of a member call nobody.
 */
export const CONCERNED: Readonly<Partial<Record<TemplateType, string>>> = {
  eventReminder: '{@assignees}',
  eventProposed: '{@validators}',
  intraRequested: '{@staff}',
  intraChanged: '{@staff}',
  intraCancelled: '{@staff}',
  intraPublished: '{@author}',
  intraRefused: '{@author}',
  intraReminder: '{@validators}',
  memberPending: '{@managers}',
  backupFailed: '{@owners}',
  backupStale: '{@owners}',
};

/** The example person each group stands for in the editor's picture: an id nobody has, which the page shows by the group's name. */
export const EXAMPLE_PEOPLE: Readonly<Record<MentionGroup, { discord: string; slack: string }>> = {
  assignees: { discord: '100000000000000001', slack: 'U0EXAMPLE01' },
  author: { discord: '100000000000000002', slack: 'U0EXAMPLE02' },
  validators: { discord: '100000000000000003', slack: 'U0EXAMPLE03' },
  managers: { discord: '100000000000000004', slack: 'U0EXAMPLE04' },
  staff: { discord: '100000000000000005', slack: 'U0EXAMPLE05' },
  owners: { discord: '100000000000000006', slack: 'U0EXAMPLE06' },
};
