// @vitest-environment node
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  chmodSync,
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

/**
 * `scripts/restore.sh` against a `docker` that is only a recorder: what the script asks Docker to do, in what order. The
 * script is for a server (POSIX shell, Docker), so the test needs a POSIX shell and is not run where there is none.
 *
 * The case it holds: going back to an earlier version. The folder is still at the version being left, and its application,
 * started on the database that was just put back, applies its migrations again at once; the earlier version then refuses a
 * database that is "newer". Found by the update suite of the quality campaign (`qa/upgrade`), which rolled back for real.
 */

/** A path as the POSIX shell of the machine reads it (Git Bash on Windows wants /c/Users/…). */
const posix = (path: string) =>
  process.platform === 'win32'
    ? path
        .replace(/^([A-Za-z]):/, (_, drive: string) => `/${drive.toLowerCase()}`)
        .split('\\')
        .join('/')
    : path;

const hasShell =
  spawnSync('sh', ['-c', 'true']).status === 0 && spawnSync('tar', ['--version']).status === 0;

const DOCKER_STUB = `#!/bin/sh
echo "docker $*" >> "$STUB_LOG"
case "$*" in
  *"ps --status running"*) echo postgres ;;
  *"ps -a -q app"*) echo app-container ;;
  "inspect "*) printf 'False\n%s\n%s/docker-compose.yml\n' "$PWD" "$PWD" ;;
  *"--entrypoint "*" app"*) if [ -f "$STUB_DIR/docker-says" ]; then cat "$STUB_DIR/docker-says" >&2; exit 1; fi ;;
esac
case "$*" in
  "compose config --images"*) printf 'postgres:17-alpine\npostgres:17-alpine\nghcr.io/edouardbautz/bde_network:9.9.9\n' ;;
  *BDE_OWNER_CHECK*) if [ -f "$STUB_DIR/foreign-owner" ]; then printf '1001\n1234\n'; else printf '1001\n1001\n'; fi ;;
  *BDE_CHECK_JS*) cat > /dev/null; if [ -f "$STUB_DIR/bad-manifest" ]; then echo "database.sql : ne correspond pas au manifeste"; exit 4; fi; if [ -f "$STUB_DIR/no-manifest" ]; then exit 3; fi; exit 0 ;;
  *"--entrypoint ls app -1 /auto-backups/pre-update /legacy-backups"*) echo "pre-update_20261015T101530Z_v1.1.0.sql.gz" ;;
  *"--entrypoint sh app -c"*"/auto-backups/pre-update/"*) gzip -c "$STUB_DIR/database.sql" ;;
  *"--entrypoint ls app -1 /auto-backups"*) printf 'bde-auto-2026-10-25_02-00-00Z.tar.gz\nbde-auto-2026-10-26_02-00-00Z.tar.gz\n' ;;
  *"--entrypoint cat app /auto-backups/"*) cat "$STUB_DIR/auto.tar.gz" ;;
  *openssl*) cat > /dev/null; if [ -f "$STUB_DIR/wrong-passphrase" ]; then exit 1; fi; cat "$STUB_DIR/auto.tar.gz" ;;
  *pg_dump*) echo "-- PostgreSQL database dump complete" ;;
  *"--entrypoint ls app"*) echo "pre-update_20261015T101530Z_v1.1.0.sql.gz" ;;
  *"--entrypoint cat app"*) gzip -c "$STUB_DIR/database.sql" ;;
  *"--entrypoint tar app -cf"*) cat "$STUB_DIR/secrets.tar" ;;
  *"--entrypoint tar app -xf"*) cat > /dev/null ;;
  *psql*) cat > /dev/null ;;
  *"--entrypoint sh app -c"*) exit 1 ;;
esac
exit 0
`;

describe.skipIf(!hasShell || process.platform === 'win32')(
  'restore.sh (a script for a Linux server: not run on Windows)',
  () => {
    let work: string;
    let log: string;

    const docker = () => readFileSync(log, 'utf8').split('\n').filter(Boolean);
    const restore = (...args: string[]) =>
      spawnSync('sh', ['scripts/restore.sh', ...args], {
        cwd: work,
        encoding: 'utf8',
        env: {
          ...process.env,
          PATH: `${posix(join(work, 'bin'))}:${process.env.PATH}`,
          STUB_LOG: posix(log),
          STUB_DIR: posix(work),
        },
      });

    beforeEach(() => {
      work = mkdtempSync(join(tmpdir(), 'bde-restore-'));
      log = join(work, 'docker.log');
      writeFileSync(log, '');
      mkdirSync(join(work, 'scripts'));
      mkdirSync(join(work, 'bin'));
      mkdirSync(join(work, 'keys'));
      writeFileSync(join(work, 'docker-compose.yml'), '');
      for (const name of ['restore.sh', 'backup.sh', 'compose-files.sh'])
        copyFileSync(join(process.cwd(), 'scripts', name), join(work, 'scripts', name));
      writeFileSync(join(work, 'bin', 'docker'), DOCKER_STUB);
      chmodSync(join(work, 'bin', 'docker'), 0o755);
      // what the stub hands back: a complete dump, and an archive of the keys that holds the one file the script looks for
      writeFileSync(
        join(work, 'database.sql'),
        'SELECT 1;\n-- PostgreSQL database dump complete\n',
      );
      writeFileSync(join(work, 'keys', 'settings_key'), 'x');
      writeFileSync(join(work, 'keys', 'auth_secret'), 'y');
      spawnSync('tar', [
        '-cf',
        join(work, 'secrets.tar'),
        '-C',
        join(work, 'keys'),
        'auth_secret',
        'settings_key',
      ]);
      // a backup made by backup.sh: the dump and a note
      writeFileSync(join(work, 'info.txt'), 'test');
      spawnSync('tar', [
        '-czf',
        join(work, 'backup.tar.gz'),
        '-C',
        work,
        'database.sql',
        'info.txt',
      ]);
    });

    beforeEach(() => {
      // an automatic backup: the dump, the keys, the logo's absence is fine, and the manifest the platform wrote
      writeFileSync(join(work, 'manifest.json'), '{}');
      spawnSync('tar', [
        '-czf',
        join(work, 'auto.tar.gz'),
        '-C',
        work,
        'database.sql',
        'secrets.tar',
        'info.txt',
        'manifest.json',
      ]);
    });

    afterEach(() => rmSync(work, { recursive: true, force: true }));

    /** The commands that start the application, after the database was replaced. */
    const startsOfTheApp = () => {
      const lines = docker();
      const replaced = lines.findIndex((line) => line.includes('psql'));
      return lines.slice(replaced + 1).filter((line) => /compose up .*\bapp\b/.test(line));
    };

    it('puts the database back and starts the application again, by default', () => {
      const result = restore('backup.tar.gz', '--yes');
      expect(result.status, result.stderr).toBe(0);
      expect(docker().some((line) => line.includes('psql'))).toBe(true);
      expect(startsOfTheApp()).toHaveLength(1);
    });

    it("hands the restored database, which belongs to the administrator, back to the application's role before it starts", () => {
      restore('backup.tar.gz', '--yes');
      const lines = docker();
      const replaced = lines.findIndex((line) => line.includes('psql'));
      const handed = lines.findIndex((line) => /compose run .*\bdatabase-role\b/.test(line));
      const started = lines.findIndex((line) => /compose up .*\bapp\b/.test(line));
      expect(handed).toBeGreaterThan(replaced);
      expect(started).toBeGreaterThan(handed);
    });

    it('makes a safety copy that names no owner: it loads on a server that has not the role', () => {
      restore('backup.tar.gz', '--yes');
      const dump = docker().find((line) => line.includes('pg_dump'));
      expect(dump).toContain('--no-owner');
      expect(dump).toContain('--no-privileges');
    });

    it('leaves the application stopped with --no-start, and says what to do next', () => {
      const result = restore('backup.tar.gz', '--no-start', '--yes');
      expect(result.status, result.stderr).toBe(0);
      expect(docker().some((line) => line.includes('psql'))).toBe(true);
      expect(startsOfTheApp()).toEqual([]);
      expect(result.stdout).toMatch(/laissée arrêtée/);
      expect(result.stdout).toMatch(/git checkout/);
    });

    it('leaves the application stopped for a copy made before an update, which only serves to go back', () => {
      const result = restore('--pre-update', '--yes');
      expect(result.status, result.stderr).toBe(0);
      expect(docker().some((line) => line.includes('psql'))).toBe(true);
      expect(startsOfTheApp()).toEqual([]);
    });

    it('looks for the copies before an update in the folder of the backups, and in the old volume that has not been carried over yet', () => {
      restore('--pre-update', '--yes');
      const lines = docker();
      expect(
        lines.some((line) => line.includes('ls app -1 /auto-backups/pre-update /legacy-backups')),
      ).toBe(true);
      const read = lines.find((line) => line.includes('--entrypoint sh app -c'));
      expect(read).toContain('/auto-backups/pre-update/$1');
      expect(read).toContain('/legacy-backups/$1');
      expect(read).toContain('pre-update_20261015T101530Z_v1.1.0.sql.gz');
    });

    describe('the backups the platform makes by itself', () => {
      it("--auto restores the newest one, read through the application's own container, keys included", () => {
        const result = restore('--auto', '--yes');
        expect(result.status, result.stderr).toBe(0);
        const lines = docker();
        expect(
          lines.some((line) =>
            line.includes('cat app /auto-backups/bde-auto-2026-10-26_02-00-00Z.tar.gz'),
          ),
        ).toBe(true);
        expect(lines.some((line) => line.includes('psql'))).toBe(true);
        // the keys come out of the archive itself: no second file to give
        expect(lines.some((line) => line.includes('tar app -xf - -C /secrets'))).toBe(true);
        expect(result.stdout).toMatch(/clés de la sauvegarde/);
        expect(result.stdout).not.toMatch(/Rappel/);
      });

      it('--auto restores the one that is named, and refuses a name that is not in the folder', () => {
        const named = restore('--auto', 'bde-auto-2026-10-25_02-00-00Z.tar.gz', '--yes');
        expect(named.status, named.stderr).toBe(0);
        expect(
          docker().some((line) =>
            line.includes('/auto-backups/bde-auto-2026-10-25_02-00-00Z.tar.gz'),
          ),
        ).toBe(true);

        writeFileSync(log, '');
        const unknown = restore('--auto', 'bde-auto-2020-01-01_00-00-00Z.tar.gz', '--yes');
        expect(unknown.status).not.toBe(0);
        expect(unknown.stderr).toMatch(/introuvable/);
        expect(docker().some((line) => line.includes('psql'))).toBe(false);
      });

      it('--auto refuses an archive that the application did not write (the folder can be open to every user of the machine)', () => {
        writeFileSync(join(work, 'foreign-owner'), '');
        const result = restore('--auto', '--yes');
        expect(result.status).not.toBe(0);
        expect(result.stderr).toMatch(/n'appartient pas à l'utilisateur de l'application/);
        expect(result.stderr).toMatch(/Rien n'a été modifié/);
        // nothing was read from it, and nothing was touched
        expect(docker().some((line) => line.includes('--entrypoint cat app /auto-backups/'))).toBe(
          false,
        );
        expect(docker().some((line) => line.includes('psql'))).toBe(false);
        expect(docker().some((line) => line.includes('stop app'))).toBe(false);
      });

      it('refuses an archive that does not match its manifest, before anything is touched', () => {
        writeFileSync(join(work, 'bad-manifest'), '');
        for (const args of [
          ['--auto', '--yes'],
          ['auto.tar.gz', '--yes'],
        ]) {
          writeFileSync(log, '');
          const result = restore(...args);
          expect(result.status, args.join(' ')).not.toBe(0);
          expect(result.stderr).toMatch(/ne correspond pas à son manifeste/);
          expect(result.stderr).toMatch(/Rien n'a été modifié/);
          expect(docker().some((line) => line.includes('psql'))).toBe(false);
          expect(
            docker().some((line) => line.includes('backup.sh') || line.includes('pg_dump')),
          ).toBe(false);
        }
      });

      it("refuses an archive of the platform's own name that has no manifest, and accepts one of backup.sh that has none", () => {
        writeFileSync(join(work, 'no-manifest'), '');
        const named = restore('--auto', '--yes');
        expect(named.status).not.toBe(0);
        expect(named.stderr).toMatch(/n'a pas de manifeste/);
        expect(docker().some((line) => line.includes('psql'))).toBe(false);

        writeFileSync(log, '');
        const byHand = restore('backup.tar.gz', '--yes');
        expect(byHand.status, byHand.stderr).toBe(0);
        expect(docker().some((line) => line.includes('psql'))).toBe(true);
      });

      it.skipIf(process.getuid?.() === 0)(
        'names the command that works for a nightly backup that only the platform may read',
        () => {
          const name = 'bde-auto-2026-11-03_02-00-00Z.tar.gz';
          writeFileSync(join(work, name), 'x');
          chmodSync(join(work, name), 0o000);
          const result = restore(name, '--yes');
          expect(result.status).toBe(1);
          expect(result.stderr).toContain(`./scripts/restore.sh --auto ${name}`);
          expect(result.stderr).not.toContain('database.sql');
          expect(docker().some((line) => line.includes('psql'))).toBe(false);
        },
      );

      it('--auto does not mix with a file or with --pre-update', () => {
        expect(restore('--auto', 'backup.tar.gz', '--yes').status).toBe(2);
        expect(restore('--auto', '--pre-update', '--yes').status).toBe(2);
      });

      it('restores the keys of a backup that holds them, and says nothing about a missing key archive', () => {
        const result = restore('auto.tar.gz', '--yes');
        expect(result.status, result.stderr).toBe(0);
        expect(docker().some((line) => line.includes('tar app -xf - -C /secrets'))).toBe(true);
        expect(result.stdout).not.toMatch(/Rappel/);
      });

      it('restores a backup kept on the server, which holds no keys: the volume of the keys is left alone, and the reminder says what to do on a new server', () => {
        const result = restore('backup.tar.gz', '--yes');
        expect(result.status, result.stderr).toBe(0);
        expect(docker().some((line) => line.includes('psql'))).toBe(true);
        // (the safety copy reads the volume; nothing is written to it)
        expect(docker().some((line) => line.includes('tar app -xf - -C /secrets'))).toBe(false);
        expect(result.stdout).toMatch(/ne contient pas les clés/);
        expect(result.stdout).toMatch(/Rappel/);
        expect(result.stdout).toMatch(/ressaisir/);
        expect(result.stdout).toMatch(/téléchargez régulièrement une sauvegarde/);
      });

      it('lets an archive of keys given by hand replace the one inside', () => {
        const result = restore('auto.tar.gz', '--secrets', 'secrets.tar', '--yes');
        // secrets.tar is not a gzip: the check of the keys archive refuses it before anything is touched
        expect(result.status).not.toBe(0);
        expect(docker().some((line) => line.includes('psql'))).toBe(false);
      });

      it("decrypts a downloaded file in the application's image, the passphrase in the environment and never on a command line", () => {
        copyFileSync(
          join(work, 'auto.tar.gz'),
          join(work, 'bde-auto-2026-10-26_02-00-00Z.tar.gz.enc'),
        );
        const result = spawnSync(
          'sh',
          ['scripts/restore.sh', 'bde-auto-2026-10-26_02-00-00Z.tar.gz.enc', '--yes'],
          {
            cwd: work,
            encoding: 'utf8',
            env: {
              ...process.env,
              PATH: `${posix(join(work, 'bin'))}:${process.env.PATH}`,
              STUB_LOG: posix(log),
              STUB_DIR: posix(work),
              BDE_BACKUP_PASSPHRASE: 'correct horse battery staple',
            },
          },
        );
        expect(result.status, result.stderr).toBe(0);
        const lines = docker();
        const decrypt = lines.find((line) => line.includes('openssl enc -d'))!;
        expect(decrypt).toContain(
          '-aes-256-cbc -pbkdf2 -iter 600000 -md sha256 -pass env:BDE_BACKUP_PASSPHRASE',
        );
        expect(lines.join('\n')).not.toContain('correct horse');
        expect(lines.some((line) => line.includes('psql'))).toBe(true);
      });

      it('stops before touching anything when the passphrase is wrong', () => {
        copyFileSync(join(work, 'auto.tar.gz'), join(work, 'download.tar.gz.enc'));
        writeFileSync(join(work, 'wrong-passphrase'), '');
        const result = spawnSync('sh', ['scripts/restore.sh', 'download.tar.gz.enc', '--yes'], {
          cwd: work,
          encoding: 'utf8',
          env: {
            ...process.env,
            PATH: `${posix(join(work, 'bin'))}:${process.env.PATH}`,
            STUB_LOG: posix(log),
            STUB_DIR: posix(work),
            BDE_BACKUP_PASSPHRASE: 'not the one',
          },
        });
        expect(result.status).not.toBe(0);
        expect(result.stderr).toMatch(/phrase de passe incorrecte/);
        const lines = docker();
        expect(lines.some((line) => line.includes('psql'))).toBe(false);
        expect(lines.some((line) => line.includes('backup.sh') || line.includes('pg_dump'))).toBe(
          false,
        );
      });

      it('asks for the passphrase, and does nothing, when there is no terminal to ask on', () => {
        copyFileSync(join(work, 'auto.tar.gz'), join(work, 'download.tar.gz.enc'));
        const result = restore('download.tar.gz.enc', '--yes');
        expect(result.status).not.toBe(0);
        expect(result.stderr).toMatch(/BDE_BACKUP_PASSPHRASE/);
        expect(docker().some((line) => line.includes('psql'))).toBe(false);
      });
    });

    describe("when the platform's image cannot be used", () => {
      const NO_NETWORK =
        'Error response from daemon: Get "https://ghcr.io/v2/": dial tcp: lookup ghcr.io: no such host\n';
      const says = (text: string) => writeFileSync(join(work, 'docker-says'), text);
      /** What the script did besides looking: nothing that stops, starts or writes. */
      const touched = () =>
        docker().filter((line) => / (stop|up|start|exec|down) |psql|tar app/.test(line));

      it.each([
        ['a file of backup.sh', ['backup.tar.gz']],
        ['the newest nightly backup', ['--auto']],
        ['the copy made before an update', ['--pre-update']],
        ['a downloaded, encrypted file', ['download.tar.gz.enc']],
      ])('says so for %s, and accuses neither the backup nor the passphrase', (_what, args) => {
        copyFileSync(join(work, 'auto.tar.gz'), join(work, 'download.tar.gz.enc'));
        says(NO_NETWORK);
        const result = restore(...args, '--yes');
        expect(result.status).toBe(1);
        expect(result.stderr).toContain("n'a pas pu être téléchargée");
        expect(result.stderr).toContain(
          "Votre sauvegarde n'est pas en cause, et rien n'a été modifié.",
        );
        expect(result.stderr).not.toMatch(/abîmé|manifeste|Aucune|phrase de passe/);
        expect(touched()).toEqual([]);
      });

      it('gives what Docker answered and the commands, those of a machine with no Internet included', () => {
        says(NO_NETWORK);
        const { stderr } = restore('backup.tar.gz', '--yes');
        expect(stderr).toContain('no such host');
        expect(stderr).toContain('docker compose pull');
        expect(stderr).toContain(
          'docker save -o bde-images.tar ghcr.io/edouardbautz/bde_network:9.9.9 postgres:17-alpine',
        );
        expect(stderr).toContain('docker load -i bde-images.tar');
        // this platform is known to run the published image: nothing about building one
        expect(stderr).not.toContain('docker-compose.build.yml');
      });

      it('gives the way of a platform built from its folder when nothing says which one this is', () => {
        writeFileSync(
          join(work, 'bin', 'docker'),
          DOCKER_STUB.replace('echo app-container', 'true'),
        );
        says(NO_NETWORK);
        expect(restore('backup.tar.gz', '--yes').stderr).toContain(
          'export COMPOSE_FILE=docker-compose.yml:docker-compose.build.yml',
        );
      });

      it('does not speak of a download when Docker fails for another reason', () => {
        says('Error response from daemon: mounts denied: the path /srv/bde is not shared\n');
        const { stderr } = restore('backup.tar.gz', '--yes');
        expect(stderr).toContain("Docker n'a pas pu démarrer l'image de la plateforme.");
        expect(stderr).toContain('mounts denied');
        expect(stderr).toContain("Votre sauvegarde n'est pas en cause");
        expect(stderr).not.toContain('téléchargée.');
      });
    });

    it('still starts the application again when the restore fails (the database is as it was)', () => {
      writeFileSync(
        join(work, 'bin', 'docker'),
        DOCKER_STUB.replace('*psql*) cat > /dev/null ;;', '*psql*) cat > /dev/null; exit 1 ;;'),
      );
      const result = restore('backup.tar.gz', '--no-start', '--yes');
      expect(result.status).not.toBe(0);
      expect(docker().filter((line) => /compose up .*\bapp\b/.test(line))).toHaveLength(1);
    });
  },
);

/**
 * The check of the manifest that restore.sh runs in the application's image (`BDE_CHECK_JS`), played here with the real program on real
 * folders: what the platform writes (`manifest.json`: the size and the SHA-256 of each file) must be what is in the archive, and nothing
 * else may be in it. The audit of v1.6.0 found that the script never read the manifest.
 */
describe('the manifest check of restore.sh', () => {
  const script = /BDE_CHECK_JS='([\s\S]*?)'\n/.exec(
    readFileSync(join(process.cwd(), 'scripts', 'restore.sh'), 'utf8'),
  )![1]!;
  let folder: string;
  beforeEach(() => {
    folder = mkdtempSync(join(tmpdir(), 'bde-manifest-'));
  });
  afterEach(() => rmSync(folder, { recursive: true, force: true }));

  const sha = (text: string) => createHash('sha256').update(text).digest('hex');
  const write = (files: Record<string, string>, manifest?: object) => {
    for (const [name, text] of Object.entries(files)) writeFileSync(join(folder, name), text);
    const entries = Object.fromEntries(
      Object.entries(files).map(([name, text]) => [
        name,
        { bytes: Buffer.byteLength(text), sha256: sha(text) },
      ]),
    );
    if (manifest !== null)
      writeFileSync(
        join(folder, 'manifest.json'),
        JSON.stringify(manifest ?? { format: 1, files: entries }),
      );
  };
  const check = () => spawnSync(process.execPath, ['-e', script, folder], { encoding: 'utf8' });

  it('accepts an archive that is what its manifest says', () => {
    write({ 'database.sql': 'SELECT 1;', 'info.txt': 'note' });
    expect(check().status).toBe(0);
  });

  it('refuses a file that was changed, with its name', () => {
    write({ 'database.sql': 'SELECT 1;', 'info.txt': 'note' });
    writeFileSync(join(folder, 'database.sql'), 'DROP TABLE "User";');
    const result = check();
    expect(result.status).toBe(4);
    expect(result.stdout).toMatch(/database\.sql/);
  });

  it('refuses a file the manifest does not list, a listed one that is missing, and a name that leaves the folder', () => {
    write({ 'database.sql': 'SELECT 1;' });
    writeFileSync(join(folder, 'secrets.tar'), 'a key the manifest never heard of');
    expect(check().status).toBe(4);
    rmSync(join(folder, 'secrets.tar'));
    expect(check().status).toBe(0);
    rmSync(join(folder, 'database.sql'));
    expect(check().status).toBe(4);
    write({}, { format: 1, files: { '../database.sql': { bytes: 0, sha256: sha('') } } });
    expect(check().status).toBe(4);
  });

  it('says there is no manifest with its own code (3), and refuses one that is not a manifest', () => {
    write({ 'database.sql': 'SELECT 1;' }, null as unknown as object);
    expect(check().status).toBe(3);
    writeFileSync(join(folder, 'manifest.json'), '{"format":1}');
    expect(check().status).toBe(4);
    writeFileSync(join(folder, 'manifest.json'), 'not json');
    expect(check().status).toBe(3);
  });
});
