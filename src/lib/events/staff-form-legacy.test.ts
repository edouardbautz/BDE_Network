import { describe, expect, it } from 'vitest';
import { bdeConfigSchema } from '@/config/schema';
import { checkStaffForm, type StaffForm } from './staff-form';
import { upgradeStaffForm } from './staff-form-legacy';
import type { StaffTemplate } from './staff-template';
import { defaultTemplate } from './staff-template-default';

/** The settings as 1.7 wrote them (`events.staffForm` with its own list of fields), read by this version: nothing an owner typed is lost. */

const OLD = {
  url: 'https://airtable.com/app1/shr1',
  provider: 'airtable',
  fields: [
    { info: 'organizerLogin', name: 'Qui organise' },
    { info: 'title', name: "Nom de l'event" },
    { info: 'title', name: 'Titre affiché' },
    { info: 'audience', name: 'Public' },
    { info: 'kind', name: 'Genre' },
    { info: 'waitingList', name: 'Waitlist' },
  ],
  dates: 'dmy',
  audiences: { STUDENTS: 'Etudiants', PISCINERS: 'Piscineux', BOTH: 'Les deux' },
  kinds: { 'Meet/meet_up': 'Meet / meet_up', Association: 'Association' },
  yes: 'true',
  no: 'false',
  waitingList: 'always',
  series: 'date',
  reminderDays: 5,
};
const config = (events: object) => ({ bde: { defaultLocale: 'fr' }, events });
const upgraded = (events: object) =>
  (upgradeStaffForm(config(events)) as { events: { staffForm: StaffForm; form: StaffTemplate } })
    .events;
const field = (template: StaffTemplate, id: string) =>
  template.fields.find((one) => one.id === id)!;

describe('the form of the staff as 1.7 wrote it', () => {
  it('keeps the address and how the form takes the answers', () => {
    expect(upgraded({ staffForm: OLD }).staffForm).toEqual({
      url: OLD.url,
      provider: 'airtable',
      dates: 'dmy',
      yes: 'true',
      no: 'false',
      series: 'date',
      reminderDays: 5,
    });
  });

  it('gives each field the name it had over there, and leaves the others without one', () => {
    const { form, staffForm } = upgraded({ staffForm: OLD });
    expect(field(form, 'organizer').externalName).toBe('Qui organise');
    expect(field(form, 'title').externalName).toBe("Nom de l'event");
    expect(field(form, 'location').externalName).toBeUndefined();
    expect(field(form, 'waiting-list').externalAlways).toBe(true);
    expect(checkStaffForm(staffForm, form)).toBeNull();
  });

  it('keeps the words of the choices, only where they differ', () => {
    const { form } = upgraded({ staffForm: OLD });
    expect(field(form, 'audience').options).toEqual([
      { id: 'students', label: 'Étudiants', externalName: 'Etudiants' },
      { id: 'pisciners', label: 'Piscineux' },
      { id: 'both', label: 'Les deux' },
    ]);
    const kinds = field(form, 'kind').options!;
    expect(kinds.find(({ id }) => id === 'meet-meet-up')!.externalName).toBe('Meet / meet_up');
  });

  it('makes a field of its own of a second name for the same thing', () => {
    expect(field(upgraded({ staffForm: OLD }).form, 'title-2')).toMatchObject({
      label: 'Titre affiché',
      externalName: 'Titre affiché',
      answer: 'event',
      source: 'title',
    });
  });

  it('asks the same things as before: the same identifiers, in the same order', () => {
    const ids = ({ fields }: StaffTemplate) => fields.map(({ id }) => id);
    const { form } = upgraded({ staffForm: { ...OLD, fields: OLD.fields.slice(0, 2) } });
    expect(ids(form)).toEqual(ids(defaultTemplate('fr')));
  });

  it('never touches what an owner wrote since, nor settings that are already of today', () => {
    const mine = { fields: defaultTemplate('en').fields.slice(0, 1) };
    expect(upgraded({ staffForm: OLD, form: mine }).form).toBe(mine);
    const today = config(upgraded({ staffForm: OLD }));
    expect(upgradeStaffForm(today)).toBe(today);
    for (const other of [null, 'x', [], {}, config({}), config({ staffForm: null })]) {
      expect(upgradeStaffForm(other)).toBe(other);
    }
  });

  it('survives what is not a field', () => {
    const fields = [
      null,
      'x',
      { info: 'nobody', name: 'X' },
      { info: 'title' },
      { info: 'title', name: ' ' },
    ];
    const { form } = upgraded({ staffForm: { ...OLD, fields, kinds: null, audiences: 3 } });
    expect(form.fields.some(({ externalName }) => externalName)).toBe(false);
  });

  it('is read by the configuration of the platform', () => {
    const read = bdeConfigSchema.safeParse({
      bde: {
        name: 'B',
        campus: 'Nice',
        timezone: 'Europe/Paris',
        defaultLocale: 'fr',
        accentColor: '#0f766e',
        logoPath: '/logo.svg',
      },
      auth: { owners: ['alice'], allowedCampuses: ['Nice'] },
      modules: { enabled: ['events'] },
      events: {
        reminderHour: 18,
        categories: [{ key: 'soiree', label: 'Soirée', color: '#9333ea' }],
        intraPublication: true,
        staffDelivery: 'form',
        staffForm: OLD,
      },
      notifications: {},
    });
    expect(read.error?.issues).toBeUndefined();
    expect(read.data?.events?.form?.fields).toHaveLength(15);
  });
});
