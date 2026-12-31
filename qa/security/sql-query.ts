import { randomBytes } from 'node:crypto';
import { JSDOM } from 'jsdom';
import { withDatabase, type Platform } from '../access/http';
import { isNotFoundPage, send, type Report } from './core';
import { readLogs } from './logs';
import { PAIRS } from './sql';

/**
 * SQL injection through the address of a page: what ZAP's rule 40024 reports ("SQL Injection - SQLite (Time Based)"). The rule sends
 * `case randomblob(<size>) when not null then 1 else 1 end` with a size that grows and says "injection" when the answers take longer and longer:
 * one measure of each, while three other threads of the scan load the same server. This plays the same thing without the noise, and more:
 *
 *  1. **the time**: the payloads of the scan from the smallest size to the largest, and those that would make PostgreSQL itself sleep, one request at
 *     a time, in turns, the medians compared: a time that depended on what is written would show in seconds;
 *  2. **the page**: a condition that is true and one that is false give the same page, which is also the page of a word that means nothing;
 *  3. **the database**: PostgreSQL writes down every statement it is sent, with its parameters: the text of the attack is in none of them.
 *
 * What is attacked is **exactly what the gate accepts** (`QUERY_TARGETS`, held equal to the entries `"proven": "query"` of `zap-accepted.json` by a test): the
 * rule is accepted on these pages and these parameters and nowhere else, so nothing is accepted that is not attacked here on every run.
 */

/** The pages and the parameters attacked here. `detectors.test.ts` holds this list equal to the one of the gate (`zap-accepted.json`, `"proven": "query"`). */
export const QUERY_TARGETS = [
  { path: '/en/events', params: ['view', 'category'] },
  { path: '/fr/events', params: ['view'] },
];

/** The rest of the address the alert was reported on: the parameter that is attacked replaces its own. */
const AROUND = { month: '2026-12', view: 'calendar', category: 'soiree' };

const address = (path: string, param: string, value: string) =>
  `${path}?${new URLSearchParams({ ...AROUND, [param]: value })}`;

const ROUNDS = 7;
/** Less than the half of the shortest sleep that is asked for, and far more than one page differs from the next. */
const SLEEP_SECONDS = 2;
const LIMIT_MS = (SLEEP_SECONDS * 1000) / 2;

const blob = (size: number) => `case randomblob(${size}) when not null then 1 else 1 end `;
const LADDER = [blob(1), blob(100_000), blob(10_000_000), blob(1_000_000_000)];
const SLEEPS: [string, string][] = [
  ["x'; SELECT pg_sleep(0); -- ", `x'; SELECT pg_sleep(${SLEEP_SECONDS}); -- `],
  [
    "x' OR (SELECT 1 FROM pg_sleep(0)) = 1 -- ",
    `x' OR (SELECT 1 FROM pg_sleep(${SLEEP_SECONDS})) = 1 -- `,
  ],
  ['(SELECT 1 FROM pg_sleep(0))', `(SELECT 1 FROM pg_sleep(${SLEEP_SECONDS}))`],
];

const median = (values: number[]) =>
  [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)] ?? 0;

function withoutScripts(body: string): string {
  const { document } = new JSDOM(body).window;
  for (const script of document.querySelectorAll('script')) script.remove();
  return document.documentElement.outerHTML;
}

/**
 * What the page shows, without what differs from one request to the next whatever is asked: the value itself, in every way it can be written, and
 * the scripts (the data of the page a second time, cut into pieces that depend on when the server sent them).
 */
export function withoutValue(body: string, value: string): string {
  const spellings = new Set([
    value,
    encodeURIComponent(value),
    new URLSearchParams({ v: value }).toString().slice(2),
    value.replaceAll('&', '&amp;'),
    value.replaceAll('&', '&amp;').replaceAll('"', '&quot;'),
    JSON.stringify(value).slice(1, -1),
    JSON.stringify(JSON.stringify(value).slice(1, -1)).slice(1, -1),
  ]);
  return [...spellings]
    .sort((a, b) => b.length - a.length)
    .reduce((text, spelling) => text.replaceAll(spelling, '<value>'), withoutScripts(body));
}

/** Has PostgreSQL write every statement in its log, runs `work`, gives back what it wrote, and puts the setting back. */
async function statementsDuring(platform: Platform, work: () => Promise<void>): Promise<string> {
  const container = process.env.QA_DATABASE_CONTAINER ?? 'qa-postgres';
  const settle = () => new Promise((resolve) => setTimeout(resolve, 1000));
  const before = readLogs(container).length;
  const set = (statement: string) =>
    withDatabase(platform, async (db) => {
      await db.query(statement);
      await db.query('SELECT pg_reload_conf()');
    });
  try {
    await set(`ALTER SYSTEM SET log_statement = 'all'`);
    await settle();
    await work();
    await settle();
  } finally {
    await set('ALTER SYSTEM RESET log_statement');
  }
  return readLogs(container).slice(before);
}

export async function checkSqlQuery(platform: Platform, report: Report): Promise<void> {
  const check = (name: string, ok: boolean, detail: string) =>
    report.check('sql-query', name, ok, detail);

  for (const { path, params } of QUERY_TARGETS) {
    const get = (param: string, value: string) =>
      send(platform, address(path, param, value), { as: 'owner' });
    if (isNotFoundPage(await send(platform, path, { as: 'owner' }))) continue; // the module is off: there is no page to attack

    for (const param of params) {
      const where = `${path} (${param})`;
      await get(param, 'warm-up');

      // 1. the time
      const times = new Map<string, number[]>();
      const statuses = new Set<number>();
      const usual = AROUND[param as keyof typeof AROUND];
      const values = [usual, 'nonsense', ...LADDER, ...SLEEPS.flat()];
      for (let round = 0; round < ROUNDS; round += 1) {
        for (const value of values) {
          const answer = await get(param, value);
          statuses.add(answer.status);
          times.set(value, [...(times.get(value) ?? []), answer.ms]);
        }
      }
      const of = (value: string) => median(times.get(value) ?? []);
      const ladder = LADDER.map(of);
      check(
        `${where}: the time does not depend on the size the scan asks for, from 1 byte to 1 GB`,
        Math.max(...ladder) - Math.min(...ladder) < LIMIT_MS && [...statuses].join() === '200',
        `${ladder.map((ms) => ms.toFixed(0)).join(', ')} ms; ${of('nonsense').toFixed(0)} ms for a word that means nothing, ${of(usual).toFixed(0)} ms for "${usual}"`,
      );
      const sleeps = SLEEPS.map(([none, some]) => of(some) - of(none));
      check(
        `${where}: PostgreSQL never sleeps ${SLEEP_SECONDS} s when it is told to`,
        sleeps.every((difference) => difference < LIMIT_MS),
        `differences of ${sleeps.map((ms) => ms.toFixed(0)).join(', ')} ms`,
      );

      // 2. the page
      const page = async (value: string) => withoutValue((await get(param, value)).body, value);
      const reference = await page('nonsense');
      const different: string[] = [];
      for (const [yes, no] of [...PAIRS, ['1=1', '1=2'] as [string, string]]) {
        const [whenTrue, whenFalse] = [await page(yes), await page(no)];
        if (whenTrue !== whenFalse || whenTrue !== reference) different.push(yes);
      }
      check(
        `${where}: a true and a false condition give the same page, the one of a word that means nothing`,
        different.length === 0 && reference.length > 10_000,
        different.length > 0 ? different.join(' | ') : `${reference.length} characters, identical`,
      );

      // 3. the database
      const marker = `qa${randomBytes(6).toString('hex')}`;
      const witness = `qa${randomBytes(6).toString('hex')}`;
      const log = await statementsDuring(platform, async () => {
        await get(param, `${marker}' OR (SELECT 1 FROM pg_sleep(1)) = 1 -- `);
        // The witness: an identifier in the address does reach the database, as a parameter. If the log did not show it, it would prove nothing.
        await send(platform, `${path}/${witness}`, { as: 'owner' });
      });
      const lines = log.split('\n');
      const asText = lines.filter((line) => line.includes(witness) && !/parameters: /i.test(line));
      check(
        `${where}: the text of the attack is in no statement PostgreSQL received (the log shows one that does reach it, as a parameter)`,
        !log.includes(marker) && log.includes(witness) && asText.length === 0,
        `${lines.filter((line) => /execute |statement: /.test(line)).length} statements read, the attack in ${lines.filter((line) => line.includes(marker)).length}, the witness in ${lines.filter((line) => line.includes(witness)).length}`,
      );
    }
  }
}
