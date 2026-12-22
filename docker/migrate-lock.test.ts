// @vitest-environment node
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { subsetLock } from './migrate-lock.mjs';

/**
 * The migration tool of the image is the tree of the project's lockfile, not a fresh resolution of the registry (audit of v1.6.0: the
 * image ran `npm install --no-package-lock prisma@…`, with no integrity check and every install script, and the tool runs at each
 * start with the keys and the database password in its environment).
 */
type Entry = {
  version: string;
  integrity?: string;
  dev?: boolean;
  dependencies?: Record<string, string>;
};
const entry = (
  version: string,
  dependencies?: Record<string, string>,
  more: object = {},
): Entry => ({
  version,
  integrity: `sha512-${version}`,
  ...(dependencies ? { dependencies } : {}),
  ...more,
});

const lock = {
  lockfileVersion: 3,
  packages: {
    '': { name: 'project' },
    'node_modules/prisma': entry('7.0.0', { a: '^1', b: '^1' }, { dev: true }),
    'node_modules/a': entry('1.0.0', { c: '^1' }),
    'node_modules/b': entry('1.0.0', { c: '^2' }),
    'node_modules/b/node_modules/c': entry('2.0.0'),
    'node_modules/c': entry('1.0.0'),
    'node_modules/next': entry('16.0.0', { c: '^1' }),
    'node_modules/effect': entry('3.22.1'),
  },
};

describe('the lockfile of the migration tool', () => {
  const { manifest, lock: cutLock } = subsetLock(lock, 'prisma', {
    effect: '^3.22.1',
    other: '^1',
  });
  const cut = { packages: cutLock.packages as Record<string, Entry> };
  const paths = Object.keys(cut.packages).filter(Boolean);

  it('keeps what the tool needs, at the nearest version (a nested one wins over the top one)', () => {
    expect(paths).toEqual([
      'node_modules/a',
      'node_modules/b',
      'node_modules/b/node_modules/c',
      'node_modules/c',
      'node_modules/prisma',
    ]);
  });

  it('keeps the versions and the integrity hashes of the project, and leaves the other packages out', () => {
    for (const path of paths) {
      const original = {
        ...(lock.packages[path as keyof typeof lock.packages] as Entry),
      } as Partial<Entry>;
      delete original.dev;
      expect(cut.packages[path]).toEqual(original);
    }
    expect(paths).not.toContain('node_modules/next');
  });

  it('is a production install (no "dev" flag), and names the tool at its exact version', () => {
    expect(JSON.stringify(cut)).not.toMatch(/"dev"/);
    expect(manifest.dependencies).toEqual({ prisma: '7.0.0' });
  });

  it('carries the overrides of the project that concern the tree, and only those', () => {
    const withEffect = subsetLock(
      {
        ...lock,
        packages: {
          ...lock.packages,
          'node_modules/a': entry('1.0.0', { c: '^1', effect: '3.20.0' }),
        },
      },
      'prisma',
      { effect: '^3.22.1', other: '^1', next: '$next' },
    );
    expect(withEffect.manifest.overrides).toEqual({ effect: '^3.22.1' });
    expect(manifest.overrides).toBeUndefined();
  });

  it('stops when a dependency is not in the lockfile, rather than let npm resolve it', () => {
    const broken = {
      ...lock,
      packages: { ...lock.packages, 'node_modules/a': entry('1.0.0', { missing: '^1' }) },
    };
    expect(() => subsetLock(broken, 'prisma')).toThrow(/missing/);
  });

  it('works on the real lockfile: the tool, the schema engine, and a hash for everything', () => {
    const real = JSON.parse(readFileSync(join(process.cwd(), 'package-lock.json'), 'utf8'));
    const projectOverrides = JSON.parse(
      readFileSync(join(process.cwd(), 'package.json'), 'utf8'),
    ).overrides;
    const result = subsetLock(real, 'prisma', projectOverrides);
    const kept = Object.entries(result.lock.packages).filter(([path]) => path) as [
      string,
      { integrity?: string; link?: boolean },
    ][];
    expect(kept.map(([path]) => path)).toEqual(
      expect.arrayContaining(['node_modules/prisma', 'node_modules/@prisma/engines']),
    );
    expect(kept.length).toBeLessThan(200);
    expect(kept.filter(([, e]) => !e.integrity && !e.link).map(([path]) => path)).toEqual([]);
  });
});

describe('the Dockerfile, for the migration tool', () => {
  const dockerfile = readFileSync(join(process.cwd(), 'Dockerfile'), 'utf8');
  const stage = dockerfile
    .slice(
      dockerfile.indexOf('FROM base AS migrate'),
      dockerfile.indexOf('FROM ', dockerfile.indexOf('FROM base AS migrate') + 10),
    )
    .split('\n')
    .filter((line) => !line.trimStart().startsWith('#'))
    .join('\n');

  it('installs it from its lockfile, with no script', () => {
    expect(stage).toMatch(/npm ci --ignore-scripts/);
    expect(stage).toMatch(
      /node docker\/migrate-lock\.mjs package-lock\.json package\.json \/opt\/migrate/,
    );
  });

  it('never installs a package from the registry on its own, outside the lockfile', () => {
    expect(stage).not.toMatch(/npm install/);
    expect(stage).not.toMatch(/--no-package-lock/);
  });
});
