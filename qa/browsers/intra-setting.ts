import { callAction, locate, readManifest } from '../access/actions-run';
import { platformFromEnvironment } from '../access/http';
import { sql } from './channels';

/** Turns the publication on the intra on or off with the action of the settings page, for a journey that is not about the settings. */
export async function setIntraPublication(on: boolean) {
  const { id, page } = locate(readManifest(), 'settings.saveEvents');
  const [row] = await sql(`SELECT config->'events' AS events FROM "PlatformSettings"`);
  const { categories, reminderHour } = row?.events ?? {};
  const call = await callAction(platformFromEnvironment(), 'owner', id, page, [
    { categories, reminderHour, intraPublication: on },
  ]);
  if (call.status >= 400 || !call.text.includes('"ok":true'))
    throw new Error(`the setting was not saved: ${call.status} ${call.text.slice(-300)}`);
}
