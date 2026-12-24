import { showWholeForm } from './event-form';
import { FIXTURES } from '../dataset';
import { sql } from './channels';
import { expect, test } from './fixtures';

/**
 * Duplicating an event, in every engine: the button of the page of an event, the form opened on what it says, the date to choose (the
 * field differs most by engine, and the end follows it), and the copy, which is a proposal like any other for somebody who proposes.
 */

const aDayAhead = (days: number) =>
  new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);

test('somebody who proposes duplicates an event, chooses its date, and nobody else sees the copy', async ({
  as,
}, testInfo) => {
  const proposer = await as('proposer');
  await proposer.goto(`/en/events/${FIXTURES.events.confirmed}`);
  const original = await proposer.getByRole('heading', { level: 1 }).innerText();
  await proposer.getByRole('button', { name: 'Duplicate' }).click();

  await expect(
    proposer.getByRole('heading', { name: 'Duplicate an event', level: 1 }),
  ).toBeVisible();
  await expect(proposer.getByRole('status').filter({ hasText: original })).toBeVisible();
  await showWholeForm(proposer);
  const title = proposer.getByRole('textbox', { name: 'Title' });
  await expect(title).toHaveValue(original);
  await expect(proposer.getByRole('combobox', { name: 'What to do with this event?' })).toHaveValue(
    'PROPOSED',
  );

  // No date is guessed: the form refuses to go, on the field to fill.
  const start = proposer.getByRole('textbox', { name: 'Start' });
  const end = proposer.getByRole('textbox', { name: 'End' });
  await expect(start).toHaveValue('');
  await proposer.getByRole('button', { name: 'Send the proposal' }).click();
  await expect(start).toHaveAttribute('aria-invalid', 'true');

  await start.fill(`${aDayAhead(50)}T19:00`);
  await expect(end).not.toHaveValue('');
  const copy = `PW ${testInfo.project.name} copy ${Date.now()}`;
  await title.fill(copy);
  await proposer.getByRole('button', { name: 'Send the proposal' }).click();
  await expect(proposer.getByRole('heading', { name: copy, level: 1 })).toBeVisible();
  await expect(proposer.getByText('Awaiting validation').first()).toBeVisible();
  const path = new URL(proposer.url()).pathname;
  expect(path).not.toContain(FIXTURES.events.confirmed);

  // The audit log says where it comes from.
  const rows = await sql(
    `SELECT metadata FROM "AuditLog" WHERE action = 'event.create' AND "targetLabel" = $1`,
    [copy],
  );
  expect(rows[0]?.metadata).toMatchObject({
    status: 'PROPOSED',
    duplicatedFrom: { id: FIXTURES.events.confirmed, title: original },
  });

  const member = await as('member');
  await member.goto(path);
  await expect(member.getByText('Page not found')).toBeVisible();
  // A member who only reads is not offered the button.
  await member.goto(`/en/events/${FIXTURES.events.confirmed}`);
  await expect(member.getByRole('heading', { name: original, level: 1 })).toBeVisible();
  await expect(member.getByRole('button', { name: 'Duplicate' })).toHaveCount(0);
});

test('a date of a series is duplicated as a single event', async ({ as }) => {
  const validator = await as('validator');
  await validator.goto(`/en/events/${FIXTURES.events.series}`);
  await validator.getByRole('button', { name: 'Duplicate' }).click();
  await expect(
    validator.getByRole('status').filter({ hasText: 'The repetition is not copied' }),
  ).toBeVisible();
  await showWholeForm(validator);
  await expect(validator.getByRole('combobox', { name: 'Repeat' })).toHaveValue('NONE');
  await expect(
    validator.getByRole('combobox', { name: 'What to do with this event?' }),
  ).toHaveValue('DRAFT');
  // Cancel goes back to the date it was opened from.
  await validator.getByRole('button', { name: 'Cancel' }).click();
  await expect(validator).toHaveURL(new RegExp(`/events/${FIXTURES.events.series}\\?occ=\\d+`));
});
