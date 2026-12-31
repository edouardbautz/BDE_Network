// @vitest-environment node
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, sep } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * What a workflow of the project may not forget: the permissions of its token, and the commit of every action that is not
 * GitHub's own. A tag moves (whoever owns the action can point \`v3\` at other code, and every workflow that uses it runs
 * that code with its token); a commit does not. Dependabot keeps the commits up to date, with the tag in a comment.
 * CodeQL had these as alerts (\`actions/unpinned-tag\`, \`actions/missing-workflow-permissions\`); this keeps them from coming back.
 */

const dir = join(process.cwd(), '.github', 'workflows');
const files = readdirSync(dir).filter((name) => name.endsWith('.yml'));

/** Every `uses:` of a workflow, with its line. */
function usesOf(text: string): { line: number; reference: string; comment: string }[] {
  return text.split('\n').flatMap((line, index) => {
    const match = /^\s*(?:-\s+)?uses:\s+(\S+)(?:\s+#\s*(.*))?$/.exec(line);
    return match ? [{ line: index + 1, reference: match[1]!, comment: match[2] ?? '' }] : [];
  });
}

/** GitHub's own actions are held by GitHub; a local action is in the repository. */
const isThirdParty = (reference: string) =>
  !reference.startsWith('./') && !/^(actions|github)\//.test(reference);

describe('the workflows', () => {
  it('are found (the checks below mean something)', () => {
    expect(files.length).toBeGreaterThanOrEqual(8);
  });

  it.each(files)('%s declares the permissions of its token, at the top', (name) => {
    expect(readFileSync(join(dir, name), 'utf8')).toMatch(/^permissions:/m);
  });

  it.each(files)(
    "%s pins every action that is not GitHub's by the full commit, with its tag in a comment",
    (name) => {
      const unpinned = usesOf(readFileSync(join(dir, name), 'utf8'))
        .filter(({ reference }) => isThirdParty(reference))
        .filter(
          ({ reference, comment }) => !/@[0-9a-f]{40}$/.test(reference) || !/^v\d/.test(comment),
        )
        .map(({ line, reference }) => `${name}:${line} ${reference}`);
      expect(unpinned).toEqual([]);
    },
  );

  it('use at least one third-party action (the test of pinning is not blind)', () => {
    const all = files.flatMap((name) => usesOf(readFileSync(join(dir, name), 'utf8')));
    expect(all.filter(({ reference }) => isThirdParty(reference)).length).toBeGreaterThan(10);
  });
});

/**
 * A test that needs a PostgreSQL skips itself when `MIGRATION_TEST_DATABASE_URL` is not set, so on a computer, and in a job that does
 * not set it, it passes by running nothing. It must therefore be named by a `vitest run` of a job that has the database
 * (`migrations` of ci.yml, `longtime` of qa.yml): the storage of the notification templates had a test of its own that no job ran, and
 * nothing said so (`service.db.test.ts`, found by reading the workflow, not by a failure).
 */
describe('the tests that need a database', () => {
  const root = process.cwd();
  const testFiles = (folder: string): string[] =>
    readdirSync(join(root, folder)).flatMap((name) => {
      const path = join(folder, name);
      if (name === 'node_modules' || name === 'generated') return [];
      if (statSync(join(root, path)).isDirectory()) return testFiles(path);
      return /\.test\.tsx?$/.test(name) ? [path.split(sep).join('/')] : [];
    });
  const needDatabase = [...testFiles('src'), ...testFiles('qa')].filter((path) =>
    /MIGRATION_TEST_DATABASE_URL|test-database/.test(readFileSync(join(root, path), 'utf8')),
  );

  /** The files and folders given to every `vitest run` of the workflows that have a database. */
  const played = ['ci.yml', 'qa.yml'].flatMap((name) =>
    readFileSync(join(dir, name), 'utf8')
      .split('\n')
      .flatMap((line) => {
        const match = /vitest run ([^|&;#]*)/.exec(line);
        if (!match) return [];
        return match[1]!
          .split(/\s+/)
          .filter((word) => word && !word.startsWith('-') && !word.startsWith('$'));
      }),
  );

  it('are found (the check below means something)', () => {
    expect(needDatabase.length).toBeGreaterThanOrEqual(8);
    expect(needDatabase).toContain('src/test/migrations/event-repeat-rules.test.ts');
    expect(played).toContain('qa');
  });

  it.each(needDatabase)('%s is run by a job that has the database', (path) => {
    const covered = played.some(
      (word) => path === word || path.startsWith(`${word.replace(/\/$/, '')}/`),
    );
    expect(
      covered,
      `no vitest run of ci.yml or qa.yml names ${path} or a folder that holds it`,
    ).toBe(true);
  });
});

/**
 * A campaign tests ONE image. Its jobs used to build it each for themselves over a layer cache they all wrote to at once: layers went missing
 * from it, a job took the server of one build from the cache, built the application again (the names of its scripts change with each build)
 * and added the scripts of that one, then put the mix back in the cache, where the WebKit journeys found it (241 failures of 248 on a sound
 * version). So the image is built once, from nothing, and handed over as a file.
 */
describe('the image of a campaign', () => {
  const campaigns = ['qa.yml', 'measures.yml', 'browsers-stress.yml'];
  const read = (name: string) => readFileSync(join(dir, name), 'utf8');
  /** A line that is a comment says nothing of what runs. */
  const code = (text: string) => text.replace(/^\s*#.*$/gm, '');
  const jobsOf = (text: string) =>
    [
      ...code(text)
        .slice(code(text).indexOf('\njobs:'))
        .matchAll(/\n {2}([a-z-]+):\n([\s\S]*?)(?=\n {2}[a-z-]+:\n|$)/g),
    ].map((match) => ({ id: match[1]!, body: match[2]! }));

  it.each(files)('%s keeps no layer of an image in a cache that jobs share', (name) => {
    expect(code(read(name))).not.toMatch(/cache-from|cache-to|type=gha/);
  });

  it.each(campaigns)('%s builds it once, from nothing', (name) => {
    const builders = jobsOf(read(name)).filter(({ body }) =>
      /docker build |build-push-action/.test(body),
    );
    expect(builders.map(({ id }) => id)).toEqual(['image']);
    expect(builders[0]!.body.match(/docker build /g)).toHaveLength(1);
    expect(builders[0]!.body).toContain('docker build --no-cache');
  });

  it.each(campaigns)('%s gives that one to every job that uses it', (name) => {
    const users = jobsOf(read(name)).filter(
      ({ id, body }) =>
        id !== 'image' && /bde-network|platform\.sh up|qa\/(upgrade|backup)\/run/.test(body),
    );
    expect(users.length).toBeGreaterThan(0);
    for (const { id, body } of users) {
      expect(body, id).toMatch(/^ {4}needs: image$/m);
      expect(body, id).toContain('docker load --input "$RUNNER_TEMP/image.tar.gz"');
    }
  });

  it('takes both halves of a build of Next.js in one layer', () => {
    const copies = readFileSync(join(process.cwd(), 'Dockerfile'), 'utf8')
      .split('\n')
      .filter((line) => /^COPY --from=builder/.test(line) && /\/app\/(\.next|public)/.test(line));
    expect(copies).toEqual(['COPY --from=builder --chown=nextjs:nodejs /app/.next/standalone ./']);
  });
});

/**
 * The workflow that makes the reference pictures runs the code of a pull request (`npm ci`, the browser tests). A token that can write,
 * left in `.git/config` by the checkout, would be readable by that code (the audit of v1.6.0). So the job that runs it holds a token that
 * only reads and keeps none (`persist-credentials: false`), and the one that writes to the branch of pictures runs nothing of the project.
 */
describe('the workflow of the reference pictures', () => {
  const text = readFileSync(join(dir, 'qa-visual-references.yml'), 'utf8');
  /** The jobs, by name, with their text. */
  const jobs = Object.fromEntries(
    [
      ...text
        .slice(text.indexOf('\njobs:'))
        .matchAll(/\n {2}([a-z-]+):\n([\s\S]*?)(?=\n {2}[a-z-]+:\n|$)/g),
    ].map((match) => [match[1]!, match[2]!]),
  );

  it('has the two jobs', () => {
    expect(Object.keys(jobs)).toEqual(['references', 'commit']);
  });

  it('reads at the top, and writes only in the job that runs nothing of the pull request', () => {
    expect(text).toMatch(/^permissions:\n {2}contents: read$/m);
    expect(jobs.references).not.toMatch(/contents: write/);
    expect(jobs.commit).toMatch(/permissions:\n {6}contents: write/);
  });

  it('keeps no credential in the folder of the code it runs', () => {
    expect(jobs.references).toMatch(
      /actions\/checkout@v\d+\n\s+with:\n\s+persist-credentials: false/,
    );
  });

  it('runs no code of the project in the job that can write', () => {
    expect(jobs.commit).not.toMatch(/checkout|npm |npx |playwright|setup-node/);
  });
});

/**
 * The checks that `main` requires are five names; three of them only report on other jobs, so that the work can be cut in parts that run at
 * the same time. A part that nobody waits for would be red without stopping anybody, and a shard or a script that is left out would not be
 * played at all: neither shows by looking at a green pull request.
 */
describe('the checks of a pull request, cut in parts', () => {
  const text = readFileSync(join(dir, 'ci.yml'), 'utf8');
  const jobs = Object.fromEntries(
    [
      ...text
        .slice(text.indexOf('\njobs:'))
        .matchAll(/\n {2}([a-z-]+):\n([\s\S]*?)(?=\n {2}[a-z-]+:\n|$)/g),
    ].map((match) => [match[1]!, match[2]!]),
  );
  const nameOf = (body: string) => /^ {4}name: (.+)$/m.exec(body)?.[1];
  const needsOf = (body: string) =>
    /^ {4}needs:\s+\[([^\]]+)\]$/m
      .exec(body)?.[1]
      ?.split(',')
      .map((name) => name.trim())
      .filter(Boolean) ??
    /^ {4}needs: ([a-z-]+)$/m.exec(body)?.slice(1) ??
    [];
  const required = [
    'ci (ubuntu-latest)',
    'ci (windows-latest)',
    'docker image',
    'migrations',
    'docs',
  ];
  const requiredJobs = Object.keys(jobs).filter((id) => required.includes(nameOf(jobs[id]!) ?? ''));

  it('gives the five names that main requires', () => {
    expect(requiredJobs.map((id) => nameOf(jobs[id]!)).sort()).toEqual([...required].sort());
  });

  it('has no job that a required check does not wait for', () => {
    const waited = new Set([...requiredJobs, ...requiredJobs.flatMap((id) => needsOf(jobs[id]!))]);
    expect(Object.keys(jobs).filter((id) => !waited.has(id))).toEqual([]);
  });

  it.each(requiredJobs.filter((id) => /^ {4}if: always\(\)$/m.test(jobs[id]!)))(
    '%s passes only when every job it waits for succeeded',
    (id) => {
      const needs = needsOf(jobs[id]!);
      expect(needs.length).toBeGreaterThan(1);
      for (const need of needs)
        expect(jobs[id]).toContain(`[ "\${{ needs.${need}.result }}" = success ]`);
    },
  );

  it('reports on the parts of three of them, whatever happened to the parts', () => {
    const reports = requiredJobs.filter((id) => needsOf(jobs[id]!).length > 0);
    expect(reports).toHaveLength(3);
    for (const id of reports) expect(jobs[id]).toMatch(/^ {4}if: always\(\)$/m);
  });

  it('plays every half of the tests on Windows', () => {
    const parts = /part: \[(.+)\]/.exec(jobs['tests-windows']!)![1]!.split(', ');
    expect(parts).toEqual(parts.map((_, index) => `${index + 1}/${parts.length}`));
  });

  it('plays every shard of the browser tests, and every script in one of them', () => {
    const script = readFileSync(join(process.cwd(), 'e2e', 'ci-browser.sh'), 'utf8');
    const shards = [...script.matchAll(/^ {2}(\d+)\)$/gm)].map((match) => match[1]);
    expect(/shard: \[(.+)\]/.exec(jobs['docker-browser']!)![1]!.split(', ')).toEqual(shards);
    // What is a script that opens a browser, and not a file the scripts share.
    const scripts = readdirSync(join(process.cwd(), 'e2e')).filter(
      (name) =>
        name.endsWith('.mjs') &&
        /puppeteer\.launch/.test(readFileSync(join(process.cwd(), 'e2e', name), 'utf8')),
    );
    expect(scripts.length).toBeGreaterThanOrEqual(8);
    expect(scripts.filter((name) => !script.includes(`node e2e/${name}`))).toEqual([]);
    // Both halves of the scenarios of the actions, and both pages of the slow connection.
    for (const part of [
      'ONLY="$FIRST',
      'EXCEPT="$FIRST',
      'PAGES=/en/events ',
      'PAGES=/en/dashboard ',
    ])
      expect(script).toContain(part);
  });
});
