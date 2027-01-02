/**
 * The settings page is a short list, and each of its lines opens one subject (`/settings?section=…`). These are the subjects that are forms
 * of the page itself; the notifications and the history have pages of their own.
 */
export const FORM_SECTIONS = [
  'identity',
  'events',
  'staff',
  'owners',
  'campuses',
  'connection',
  'features',
] as const;
export type FormSection = (typeof FORM_SECTIONS)[number];
export type SettingsSection = FormSection | 'backups';

const SECTIONS: readonly string[] = [...FORM_SECTIONS, 'backups'];

/** What the address asks for: one of the subjects, or null (the list) for anything else. */
export function readSection(raw: string | string[] | undefined): SettingsSection | null {
  const value = Array.isArray(raw) ? raw[0] : raw;
  return value !== undefined && SECTIONS.includes(value) ? (value as SettingsSection) : null;
}

export const sectionHref = (section: SettingsSection): string => `/settings?section=${section}`;
