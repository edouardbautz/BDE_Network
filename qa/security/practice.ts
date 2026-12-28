import { callAction, contextOf, locate, readManifest } from '../access/actions-run';
import { CASES } from '../access/actions';
import { changedTables, snapshot, withDatabase, type Platform } from '../access/http';
import { resetDatabase } from '../reset';
import { Report } from './core';

/**
 * The training pages of the tutorial (`/tutorial/…`) are harmless whatever is asked from them: every server action of the platform, with the
 * arguments that make it work, sent by the owner to the address of a training page. Not one may change a row, and what is refused here is what
 * works from the real page: the access matrix plays the same cases there, and one is played again below as a control.
 */
const AREA = 'practice';
const TRAINING_PAGE = '/fr/tutorial/role';

export async function checkPractice(platform: Platform, report: Report): Promise<void> {
  const manifest = readManifest();
  await withDatabase(platform, async (db) => {
    await resetDatabase(db);
    const context = await contextOf(db);
    for (const item of CASES) {
      await item.prepare?.(db, context);
      const { id } = locate(manifest, item.action);
      const before = await snapshot(db);
      const call = await callAction(platform, 'owner', id, TRAINING_PAGE, item.args(context));
      const changed = changedTables(before, await snapshot(db));
      report.check(
        AREA,
        `${item.action} (${item.label}) changes nothing from a training page`,
        changed.length === 0,
        changed.length === 0 ? `${call.status}` : `changed ${changed.join(', ')}`,
      );
      if (changed.length > 0) await resetDatabase(db);
    }

    // The mark can only take rights away: put by a visitor on a request to a real page, it refuses them there too.
    // A role, not an event: the control must also write where the events module is off.
    const create = CASES.find(
      (item) => item.action === 'roles.createRole' && item.allowed('owner', 'events-disabled'),
    );
    if (!create) throw new Error('the matrix has no case that creates a role');
    const { id, page } = locate(manifest, create.action);
    const real = async (headers: Record<string, string>) => {
      await resetDatabase(db);
      const before = await snapshot(db);
      await callAction(platform, 'owner', id, page, create.args(context), headers);
      return changedTables(before, await snapshot(db));
    };
    const marked = await real({ 'x-bde-practice': '1' });
    report.check(
      AREA,
      'the mark of a training page, sent by hand to a real page, only refuses',
      marked.length === 0,
      marked.join(', '),
    );
    const control = await real({});
    report.check(
      AREA,
      'control: the same action does write from its own page',
      control.includes('Role'),
      control.join(', ') || 'changed nothing',
    );
    await resetDatabase(db);
  });
}
