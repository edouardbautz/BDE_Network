// @vitest-environment node
import { spawnSync } from 'node:child_process';
import {
  chmodSync,
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join, sep } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// Each test runs the real scripts, one of them twice: a restore takes 2.6 s on the Windows machines of the CI, and the usual limit of
// 5 s was passed.
vi.setConfig({ testTimeout: 30_000 });

/**
 * A platform is started again with the compose files that started it. `docker compose up -d` alone starts the published image: on a
 * platform built from its folder, `scripts/restore.sh` did that in the middle of a restore, and the published image, older, refused the
 * database. Played against a `docker` that is only a recorder, on Linux and on Windows (Git Bash), where both scripts are supported.
 */
const hasShell =
  spawnSync('sh', ['-c', 'true']).status === 0 && spawnSync('tar', ['--version']).status === 0;

const BUILD_COMMAND =
  'docker compose -f docker-compose.yml -f docker-compose.build.yml up --build -d';

/** Writes each command with the compose files it was given; answers what a container of the application says of itself. */
const DOCKER_STUB = `#!/bin/sh
echo "[\${COMPOSE_FILE:-}] docker $*" >> "$STUB_LOG"
case "$*" in
  *"ps --status running"*) [ -f "$STUB_DIR/no-database" ] || echo postgres ;;
  *"ps -a -q app"*) [ -f "$STUB_DIR/labels" ] && echo app-container ;;
  "inspect "*) cat "$STUB_DIR/labels" ;;
  *"start app"*) [ -f "$STUB_DIR/labels" ] || exit 1 ;;
  *BDE_CHECK_JS*) cat > /dev/null; exit 3 ;;
  *pg_dump*) echo "-- PostgreSQL database dump complete" ;;
  *"--entrypoint tar app -cf"*) cat "$STUB_DIR/secrets.tar" ;;
  *psql*) cat > /dev/null; [ ! -f "$STUB_DIR/database-fails" ] || exit 1 ;;
  *"--entrypoint sh app -c"*) exit 1 ;;
esac
exit 0
`;

it('has a shell to run on in CI, Windows included (the tests below are not skipped there)', () => {
  if (process.env.CI) expect(hasShell).toBe(true);
});

describe.skipIf(!hasShell)('the compose files a platform is started again with', () => {
  let work: string;
  let log: string;

  beforeEach(() => {
    work = realpathSync.native(mkdtempSync(join(tmpdir(), 'bde-compose-')));
    log = join(work, 'docker.log');
    writeFileSync(log, '');
    for (const folder of ['scripts', 'bin', 'keys']) mkdirSync(join(work, folder));
    for (const name of ['restore.sh', 'backup.sh', 'compose-files.sh']) {
      const source = join(process.cwd(), 'scripts', name);
      if (existsSync(source)) copyFileSync(source, join(work, 'scripts', name));
    }
    for (const name of ['docker-compose.yml', 'docker-compose.build.yml', 'my server.yml'])
      writeFileSync(join(work, name), '');
    writeFileSync(join(work, 'bin', 'docker'), DOCKER_STUB);
    chmodSync(join(work, 'bin', 'docker'), 0o755);
    writeFileSync(join(work, 'database.sql'), '-- PostgreSQL database dump complete\n');
    writeFileSync(join(work, 'keys', 'settings_key'), 'x');
    // relative names: the tar of Git Bash takes "C:" for a server
    spawnSync('tar', ['-cf', 'secrets.tar', '-C', 'keys', 'settings_key'], { cwd: work });
    spawnSync('tar', ['-czf', 'backup.tar.gz', 'database.sql'], { cwd: work });
  });

  afterEach(() => rmSync(work, { recursive: true, force: true }));

  /** What Docker wrote on the container of the application: absolute paths of the system, separated by commas. */
  const startedWith = (files: string[], { folder = work, oneoff = false } = {}) => {
    const paths = files.map((file) => `${folder}${sep}${file}`).join(',');
    writeFileSync(join(work, 'labels'), `${oneoff ? 'True' : 'False'}\n${folder}\n${paths}\n`);
    return paths;
  };

  const run = (script: string, args: string[], env: Record<string, string> = {}) => {
    const inherited = { ...process.env };
    delete inherited.COMPOSE_FILE;
    const path = Object.keys(inherited).find((name) => name.toUpperCase() === 'PATH')!;
    return spawnSync('sh', [`scripts/${script}`, ...args], {
      cwd: work,
      encoding: 'utf8',
      env: {
        ...inherited,
        [path]: `${join(work, 'bin')}${delimiter}${inherited[path]}`,
        STUB_LOG: log.split(sep).join('/'),
        STUB_DIR: work.split(sep).join('/'),
        ...env,
      },
    });
  };
  const restore = (env: Record<string, string> = {}, ...args: string[]) =>
    run('restore.sh', ['backup.tar.gz', '--yes', ...args], env);
  const lines = () => readFileSync(log, 'utf8').split('\n').filter(Boolean);
  /** The compose files given to the command that starts the application again. */
  const startsOfTheApp = () =>
    lines()
      .filter((line) => /docker compose up .*\bapp\b/.test(line))
      .map((line) => /^\[(.*?)\] /.exec(line)![1]);

  it('the published image: the one file that started it', () => {
    const files = startedWith(['docker-compose.yml']);
    const result = restore();
    expect(result.status, result.stderr).toBe(0);
    expect(startsOfTheApp()).toEqual([files]);
    expect(result.stdout).toContain("relancée comme elle l'était (docker compose up -d)");
  });

  it('an image built from the folder: both files, for every container the scripts make of the application', () => {
    const files = startedWith(['docker-compose.yml', 'docker-compose.build.yml']);
    const result = restore();
    expect(result.status, result.stderr).toBe(0);
    expect(startsOfTheApp()).toEqual([files]);
    expect(result.stdout).toContain(BUILD_COMMAND);
    // the safety copy (backup.sh) included: the keys are read with the image of this platform, not a published one to download
    const made = lines().filter((line) => line.includes('compose run'));
    expect(made.length).toBeGreaterThan(2);
    for (const line of made) expect(line.startsWith(`[${files}]`), line).toBe(true);
  });

  it('files of the operator are kept, in their order', () => {
    const files = startedWith(['docker-compose.yml', 'my server.yml']);
    const result = restore();
    expect(startsOfTheApp()).toEqual([files]);
    expect(result.stdout).toContain(
      "docker compose -f docker-compose.yml -f 'my server.yml' up -d",
    );
  });

  it('COMPOSE_FILE is followed, from the environment or from .env, before what the container says', () => {
    startedWith(['docker-compose.yml']);
    const own = 'docker-compose.yml:docker-compose.build.yml';
    expect(restore({ COMPOSE_FILE: own, COMPOSE_PATH_SEPARATOR: ':' }).status).toBe(0);
    // (Git Bash writes the ":" of a list its own way for a Windows program, not for a shell script)
    expect(startsOfTheApp()).toEqual([own]);

    writeFileSync(log, '');
    writeFileSync(join(work, '.env'), `COMPOSE_FILE=${own}\nCOMPOSE_PATH_SEPARATOR=:\n`);
    const result = restore();
    expect(result.status, result.stderr).toBe(0);
    // docker compose reads .env by itself: nothing must be put over it
    expect(startsOfTheApp()).toEqual(['']);
    expect(result.stdout).toContain('docker compose up --build -d');
  });

  describe('when nothing says how it was started', () => {
    const expectNoStart = (result: ReturnType<typeof restore>) => {
      expect(result.status, result.stderr).toBe(3);
      expect(lines().some((line) => line.includes('psql'))).toBe(true); // the data is there
      expect(startsOfTheApp()).toEqual([]);
      expect(result.stdout).toContain('Application laissée arrêtée');
      expect(result.stdout).toMatch(/^ +docker compose up -d$/m);
      expect(result.stdout).toContain(BUILD_COMMAND);
    };

    it('no container (docker compose down): it does not guess, and gives both commands', () => {
      expectNoStart(restore());
    });

    it('a comment about COMPOSE_FILE in .env, or an empty one, says nothing', () => {
      writeFileSync(join(work, '.env'), '# COMPOSE_FILE=docker-compose.yml\nCOMPOSE_FILE=\n');
      expectNoStart(restore());
    });

    it('a container of another folder of the same name', () => {
      const other = realpathSync.native(mkdtempSync(join(tmpdir(), 'bde-other-')));
      writeFileSync(join(other, 'docker-compose.yml'), '');
      startedWith(['docker-compose.yml'], { folder: other });
      expectNoStart(restore());
      rmSync(other, { recursive: true, force: true });
    });

    it('a file that is no longer there', () => {
      startedWith(['docker-compose.yml', 'gone.yml']);
      expectNoStart(restore());
    });

    it('a container made for one command (docker compose run)', () => {
      startedWith(['docker-compose.yml'], { oneoff: true });
      expectNoStart(restore());
    });

    it('a restore that fails starts the very container it stopped, and no other', () => {
      startedWith(['docker-compose.yml', 'gone.yml']);
      writeFileSync(join(work, 'database-fails'), '');
      const result = restore();
      expect(result.status).toBe(1);
      expect(startsOfTheApp()).toEqual([]);
      expect(lines().filter((line) => line.endsWith('docker compose start app'))).toHaveLength(1);
    });
  });

  it('a restore that fails starts the platform again with its own files', () => {
    const files = startedWith(['docker-compose.yml', 'docker-compose.build.yml']);
    writeFileSync(join(work, 'database-fails'), '');
    expect(restore().status).toBe(1);
    expect(startsOfTheApp()).toEqual([files]);
  });

  it('--no-start says the command of this platform for the version one goes back to', () => {
    startedWith(['docker-compose.yml', 'docker-compose.build.yml']);
    const result = restore({}, '--no-start');
    expect(result.status, result.stderr).toBe(0);
    expect(startsOfTheApp()).toEqual([]);
    expect(result.stdout).toContain('git checkout <la version>');
    expect(result.stdout).toContain(BUILD_COMMAND);
  });

  it('backup.sh gives the command of this platform when the database is stopped', () => {
    startedWith(['docker-compose.yml', 'docker-compose.build.yml']);
    writeFileSync(join(work, 'no-database'), '');
    const result = run('backup.sh', []);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain(BUILD_COMMAND);
  });
});
