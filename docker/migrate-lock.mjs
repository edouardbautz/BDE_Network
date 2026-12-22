// The lockfile of the migration tool (the Prisma CLI of the image), cut out of the project's own lockfile.
//
// The image used to run `npm install --no-package-lock prisma@<version>`: every build resolved the whole tree of the CLI again, from the
// registry, with no integrity check and with the install scripts of every package running. That tool then runs at every start, with the
// keys and the database password in its environment. Now the tree is the one of `package-lock.json` (what the tests and the audit saw, with
// the integrity hash of every tarball), kept to what the CLI needs, and installed with `npm ci --ignore-scripts`.
//
//   node docker/migrate-lock.mjs <package-lock.json> <package.json> <folder>
//   writes <folder>/package.json and <folder>/package-lock.json
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

/** The entry that `name` resolves to from the package at `from` ('' is the project): the nearest `node_modules` up the path, like Node. */
function resolve(packages, from, name) {
  let base = from;
  for (;;) {
    const candidate = `${base ? `${base}/` : ''}node_modules/${name}`;
    if (packages[candidate]) return candidate;
    if (!base) return null;
    const cut = base.lastIndexOf('/node_modules/');
    base = cut >= 0 ? base.slice(0, cut) : '';
  }
}

/** Every dependency npm installs for a package: `dependencies`, `optionalDependencies` and the peers that are not optional. */
function wanted(entry) {
  const names = new Set([
    ...Object.keys(entry.dependencies ?? {}),
    ...Object.keys(entry.optionalDependencies ?? {}),
  ]);
  for (const name of Object.keys(entry.peerDependencies ?? {})) {
    if (!entry.peerDependenciesMeta?.[name]?.optional) names.add(name);
  }
  return [...names];
}

/**
 * The lockfile of `name` and what it needs, with the same versions, paths and integrity as in `lock`. The flags that say "only for
 * development" are dropped (here the tool is the production dependency). Throws when a dependency of the tree is not in the lockfile:
 * better a build that stops than a tree that npm would resolve by itself. The overrides of the project that name a package of the tree
 * (a plain version: `effect`, `cross-spawn`, `mysql2`) go in the manifest: the CLI pins those packages exactly, and without the override
 * npm finds the lockfile out of step with it.
 */
export function subsetLock(lock, name, projectOverrides = {}) {
  const packages = lock.packages ?? {};
  const root = `node_modules/${name}`;
  if (!packages[root]) throw new Error(`${name} is not in the lockfile`);

  const kept = new Set();
  const todo = [root];
  while (todo.length > 0) {
    const path = todo.pop();
    if (kept.has(path)) continue;
    kept.add(path);
    const entry = packages[path];
    for (const dependency of wanted(entry)) {
      const found = resolve(packages, path, dependency);
      if (found) todo.push(found);
      else if (!(dependency in (entry.optionalDependencies ?? {}))) {
        throw new Error(`${path} needs ${dependency}, which the lockfile does not have`);
      }
    }
  }

  const out = {};
  for (const path of [...kept].sort()) {
    const entry = { ...packages[path] };
    delete entry.dev;
    delete entry.devOptional;
    out[path] = entry;
  }
  const inTree = new Set(
    [...kept].map((path) => path.slice(path.lastIndexOf('node_modules/') + 13)),
  );
  const overrides = Object.fromEntries(
    Object.entries(projectOverrides).filter(
      ([key, spec]) => typeof spec === 'string' && !spec.startsWith('$') && inTree.has(key),
    ),
  );
  const manifest = {
    name: 'bde-network-migrate',
    version: '0.0.0',
    private: true,
    dependencies: { [name]: packages[root].version },
    ...(Object.keys(overrides).length > 0 ? { overrides } : {}),
  };
  return {
    manifest,
    lock: {
      name: manifest.name,
      version: manifest.version,
      lockfileVersion: lock.lockfileVersion,
      requires: true,
      packages: {
        '': { name: manifest.name, version: manifest.version, dependencies: manifest.dependencies },
        ...out,
      },
    },
  };
}

if (process.argv[1] && import.meta.url.endsWith(process.argv[1].split(/[\\/]/).pop())) {
  const [lockPath, projectPath, folder] = process.argv.slice(2);
  if (!lockPath || !projectPath || !folder) {
    throw new Error(
      'usage: node docker/migrate-lock.mjs <package-lock.json> <package.json> <folder>',
    );
  }
  const { manifest, lock } = subsetLock(
    JSON.parse(readFileSync(lockPath, 'utf8')),
    'prisma',
    JSON.parse(readFileSync(projectPath, 'utf8')).overrides,
  );
  mkdirSync(folder, { recursive: true });
  writeFileSync(join(folder, 'package.json'), `${JSON.stringify(manifest, null, 2)}\n`);
  writeFileSync(join(folder, 'package-lock.json'), `${JSON.stringify(lock, null, 2)}\n`);
}
