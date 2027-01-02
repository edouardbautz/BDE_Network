import { describe, expect, it } from 'vitest';
import { load as parse } from 'js-yaml';
import { checkStaffForm } from '@/lib/events/staff-form';
import { upgradeStaffForm } from '@/lib/events/staff-form-legacy';
import { readAnswers } from '@/lib/events/staff-template';
import { answersOf, readSending, SENT_EVENTS, STAFF_FORM_CONFIG } from './fixture-staff-form';

describe('the staff with a form of its own, in the update suite', () => {
  const { events } = upgradeStaffForm(
    parse(`bde: { defaultLocale: fr }\nevents:\n${STAFF_FORM_CONFIG}`),
  ) as { events: { staffForm: never; form: never } };

  it('has settings this version reads as a form that can be used', () => {
    expect(checkStaffForm(events.staffForm, events.form)).toBeNull();
  });

  it('expects answers the form takes, every one of them', () => {
    for (const { said } of SENT_EVENTS) {
      expect(readAnswers(events.form, answersOf(said))).toEqual(answersOf(said));
    }
  });

  it('reads the state and the address on a page', () => {
    const page =
      '<span>To send again</span><a href="https://forms.example.org/x?b=1&amp;a=l&#x27;%C3%A9">';
    expect(readSending(page)).toEqual({ shown: 'To send again', filled: [["a=l'é", 'b=1']] });
    expect(readSending('<p>To send</p')).toEqual({ shown: 'To send', filled: [] });
  });
});
