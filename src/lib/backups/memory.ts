import { readStatus, writeStatus, record, type Attempt, type BackupStatus } from './status';

/**
 * What the status file could not hold, kept in memory for the life of the process: when the folder cannot be written, or its disk is full,
 * the file next to the backups cannot be written either, and a failure that nobody wrote down is a failure nobody is told about and that is
 * tried again at every look of the loop. On `globalThis`: the loop and the Settings page are bundled apart by Next.js.
 */
const MEMORY = Symbol.for('bde-network.backups.memory');
const HORIZON_MS = 2 * 86_400_000;

interface Memory {
  attempts: Attempt[];
  alerts: BackupStatus['alerts'];
}

function memory(): Memory {
  const scope = globalThis as typeof globalThis & { [MEMORY]?: Memory };
  return (scope[MEMORY] ??= { attempts: [], alerts: {} });
}

/** For the tests: forgets what was only in memory. */
export function forgetVolatileState(): void {
  const kept = memory();
  kept.attempts = [];
  kept.alerts = {};
}

export function rememberAttempt(attempt: Attempt): void {
  memory().attempts.push(attempt);
}

export function rememberAlert(key: 'failed' | 'stale', day: string): void {
  memory().alerts[key] = day;
}

/** Writes an attempt down in the file or, when it cannot be written, in memory. Never throws: it says what happened, it is not what happens. */
export async function noteAttempt(dir: string, status: BackupStatus, attempt: Attempt) {
  try {
    await writeStatus(dir, record(status, attempt));
  } catch {
    rememberAttempt(attempt);
  }
}

const later = (a: string | undefined, b: string | undefined) =>
  a && b ? (a > b ? a : b) : (a ?? b);

/** The status file and what could not be written to it. */
export async function readState(dir: string, now: Date): Promise<BackupStatus> {
  const status = await readStatus(dir, now);
  const kept = memory();
  const horizon = now.getTime() - HORIZON_MS;
  kept.attempts = kept.attempts.filter((attempt) => Date.parse(attempt.at) >= horizon);
  const failed = later(status.alerts.failed, kept.alerts.failed);
  const stale = later(status.alerts.stale, kept.alerts.stale);
  return {
    ...status,
    attempts: [...status.attempts, ...kept.attempts].sort((a, b) => a.at.localeCompare(b.at)),
    alerts: { ...(failed && { failed }), ...(stale && { stale }) },
  };
}
