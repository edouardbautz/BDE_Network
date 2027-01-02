import type { IntraAudience } from '@/generated/prisma/client';
import { INTRA_AUDIENCES, INTRA_KINDS } from './intra-values';
import { audienceId, kindId, NICE_TEMPLATE, readAnswers, type Answers } from './staff-template';

export { INTRA_AUDIENCES, INTRA_KINDS };

// What the school's staff needs to publish an event on the intra 42 (the event form of the intra, common to the whole
// network). They sit on the event, all set or none; the form and the server action share this pure module, like
// `input.ts` (the browser shows the errors, the server checks again).

export const INTRA_MAX_PEOPLE_LIMIT = 10_000;
/** A year: the delay before the start after which nobody can unsubscribe. */
export const INTRA_UNSUBSCRIBE_HOURS_LIMIT = 8_760;
export const INTRA_KEYWORDS_LIMIT = 20;
export const INTRA_KEYWORD_MAX_LENGTH = 40;
export const INTRA_LOGIN_MAX_LENGTH = 30;

/** An intra login: lower case letters, digits, hyphen and underscore. */
const LOGIN_PATTERN = /^[a-z0-9_-]+$/;

export interface IntraFields {
  organizerLogin: string;
  audience: IntraAudience;
  maxPeople: number;
  waitingList: boolean;
  kind: string;
  unsubscribeHours: number;
  /** At least one, copied to the intra as a comma separated list. */
  keywords: string[];
}

/** Raw values as submitted by the form (all strings). `intraWaitingList` is `yes`, `no` or empty. */
export interface RawIntra {
  intraOrganizerLogin: string;
  intraAudience: string;
  intraMaxPeople: string;
  intraWaitingList: string;
  intraKind: string;
  intraUnsubscribeHours: string;
  intraKeywords: string[];
}

export type IntraField = keyof RawIntra;
/** Keys of `events.form.errors.*` in the message catalogs. */
export type IntraErrorCode = 'required' | 'tooLong' | 'invalid' | 'tooMany' | 'tooBig';
export type IntraErrors = Partial<Record<IntraField, IntraErrorCode>>;

/** What an Event row holds of them: the answers to the form of the staff (`staff-template.ts`), or nothing. */
export interface IntraColumns {
  formAnswers?: unknown;
}

/** A keyword as it is kept: one line, spaces collapsed, no comma (the intra takes a list separated by commas). */
export function normalizeKeyword(value: string): string {
  return value.replace(/,/g, ' ').replace(/\s+/g, ' ').trim();
}

/** The keywords as they are kept: normalised, empty ones dropped, the same word once (whatever its case). */
export function normalizeKeywords(values: readonly string[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const value of values) {
    const keyword = normalizeKeyword(value);
    const key = keyword.toLocaleLowerCase();
    if (keyword === '' || seen.has(key)) continue;
    seen.add(key);
    result.push(keyword);
  }
  return result;
}

function integerIn(value: string, min: number, max: number): number | 'invalid' | 'tooBig' {
  const text = value.trim();
  if (!/^\d{1,9}$/.test(text)) return 'invalid';
  const number = Number(text);
  if (number < min) return 'invalid';
  return number > max ? 'tooBig' : number;
}

/** Validates the intra fields. Every problem is reported, one code per field. */
export function parseIntra(
  raw: RawIntra,
): { ok: true; data: IntraFields } | { ok: false; errors: IntraErrors } {
  const errors: IntraErrors = {};

  const organizerLogin = raw.intraOrganizerLogin.trim().toLowerCase();
  if (organizerLogin === '') errors.intraOrganizerLogin = 'required';
  else if (organizerLogin.length > INTRA_LOGIN_MAX_LENGTH) errors.intraOrganizerLogin = 'tooLong';
  else if (!LOGIN_PATTERN.test(organizerLogin)) errors.intraOrganizerLogin = 'invalid';

  const audience = INTRA_AUDIENCES.find((value) => value === raw.intraAudience);
  if (!audience) errors.intraAudience = raw.intraAudience === '' ? 'required' : 'invalid';

  let maxPeople = 0;
  if (raw.intraMaxPeople.trim() === '') errors.intraMaxPeople = 'required';
  else {
    const parsed = integerIn(raw.intraMaxPeople, 1, INTRA_MAX_PEOPLE_LIMIT);
    if (typeof parsed === 'number') maxPeople = parsed;
    else errors.intraMaxPeople = parsed;
  }

  if (raw.intraWaitingList === '') errors.intraWaitingList = 'required';
  else if (raw.intraWaitingList !== 'yes' && raw.intraWaitingList !== 'no') {
    errors.intraWaitingList = 'invalid';
  }

  const kind = INTRA_KINDS.find((value) => value === raw.intraKind);
  if (!kind) errors.intraKind = raw.intraKind === '' ? 'required' : 'invalid';

  let unsubscribeHours = 0;
  if (raw.intraUnsubscribeHours.trim() === '') errors.intraUnsubscribeHours = 'required';
  else {
    const parsed = integerIn(raw.intraUnsubscribeHours, 0, INTRA_UNSUBSCRIBE_HOURS_LIMIT);
    if (typeof parsed === 'number') unsubscribeHours = parsed;
    else errors.intraUnsubscribeHours = parsed;
  }

  const keywords = normalizeKeywords(raw.intraKeywords);
  if (keywords.length === 0) errors.intraKeywords = 'required';
  else if (keywords.length > INTRA_KEYWORDS_LIMIT) errors.intraKeywords = 'tooMany';
  else if (keywords.some((keyword) => keyword.length > INTRA_KEYWORD_MAX_LENGTH)) {
    errors.intraKeywords = 'tooLong';
  }

  if (Object.keys(errors).length > 0 || !audience || !kind) return { ok: false, errors };
  return {
    ok: true,
    data: {
      organizerLogin,
      audience,
      maxPeople,
      waitingList: raw.intraWaitingList === 'yes',
      kind,
      unsubscribeHours,
      keywords,
    },
  };
}

/** The intra fields of an event row, or null when it has none, or only some. */
export function intraOf(row: IntraColumns): IntraFields | null {
  const answers = readAnswers(NICE_TEMPLATE, row.formAnswers);
  const audience = INTRA_AUDIENCES.find((value) => audienceId(value) === answers.audience);
  const kind = INTRA_KINDS.find((value) => kindId(value) === answers.kind);
  const { organizer } = answers;
  const maxPeople = answers['max-people'];
  const waitingList = answers['waiting-list'];
  const unsubscribeHours = answers['unsubscribe-hours'];
  const keywords = normalizeKeywords(String(answers.keywords ?? '').split(','));
  if (
    typeof organizer !== 'string' ||
    !audience ||
    typeof maxPeople !== 'number' ||
    typeof waitingList !== 'boolean' ||
    !kind ||
    typeof unsubscribeHours !== 'number' ||
    keywords.length === 0
  ) {
    return null;
  }
  return {
    organizerLogin: organizer,
    audience,
    maxPeople,
    waitingList,
    kind,
    unsubscribeHours,
    keywords,
  };
}

/** The column to write for validated fields; nothing to write for none. */
export function intraColumns(fields: IntraFields | null): { formAnswers?: Answers } {
  if (!fields) return {};
  return {
    formAnswers: {
      organizer: fields.organizerLogin,
      audience: audienceId(fields.audience),
      'max-people': fields.maxPeople,
      'waiting-list': fields.waitingList,
      kind: kindId(fields.kind),
      'unsubscribe-hours': fields.unsubscribeHours,
      keywords: fields.keywords.join(', '),
    },
  };
}

export function sameIntra(a: IntraFields | null, b: IntraFields | null): boolean {
  if (a === null || b === null) return a === b;
  return (
    a.organizerLogin === b.organizerLogin &&
    a.audience === b.audience &&
    a.maxPeople === b.maxPeople &&
    a.waitingList === b.waitingList &&
    a.kind === b.kind &&
    a.unsubscribeHours === b.unsubscribeHours &&
    a.keywords.length === b.keywords.length &&
    a.keywords.every((keyword, index) => keyword === b.keywords[index])
  );
}

/** The form's raw values for an event: what it has, or the starting point of a new one (the author as organizer). */
export function rawIntraOf(row: IntraColumns | null, authorLogin: string): RawIntra {
  const fields = row ? intraOf(row) : null;
  if (!fields) {
    return {
      intraOrganizerLogin: authorLogin,
      intraAudience: '',
      intraMaxPeople: '',
      intraWaitingList: '',
      intraKind: '',
      intraUnsubscribeHours: '',
      intraKeywords: [],
    };
  }
  return {
    intraOrganizerLogin: fields.organizerLogin,
    intraAudience: fields.audience,
    intraMaxPeople: String(fields.maxPeople),
    intraWaitingList: fields.waitingList ? 'yes' : 'no',
    intraKind: fields.kind,
    intraUnsubscribeHours: String(fields.unsubscribeHours),
    intraKeywords: fields.keywords,
  };
}

/** What stays the same from one event to the next. The number of people, the waiting list and the keywords are each event's own. */
export const INTRA_KEPT_FIELDS = [
  'intraOrganizerLogin',
  'intraAudience',
  'intraKind',
  'intraUnsubscribeHours',
] as const satisfies readonly IntraField[];
export type IntraKeptField = (typeof INTRA_KEPT_FIELDS)[number];

/** A new event that starts from the person's last one: the fields that are kept, the others left empty to be answered. */
export function rawIntraFromLast(last: IntraColumns, authorLogin: string): RawIntra {
  const before = rawIntraOf(last, authorLogin);
  const kept = Object.fromEntries(INTRA_KEPT_FIELDS.map((name) => [name, before[name]]));
  return { ...rawIntraOf(null, authorLogin), ...kept };
}

/** The kinds as the form's select groups them: `Meet/meet_up` is "meet_up" in the group "Meet"; one with no slash stands alone. */
export function groupedKinds(): {
  group: string | null;
  kinds: { value: string; label: string }[];
}[] {
  const groups: { group: string | null; kinds: { value: string; label: string }[] }[] = [];
  for (const value of INTRA_KINDS) {
    const slash = value.indexOf('/');
    const group = slash === -1 ? null : value.slice(0, slash);
    const label = slash === -1 ? value : value.slice(slash + 1);
    const last = groups[groups.length - 1];
    if (group !== null && last?.group === group) last.kinds.push({ value, label });
    else groups.push({ group, kinds: [{ value, label }] });
  }
  return groups;
}
