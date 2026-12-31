// The one place that creates and removes git worktrees (docs/architecture.md, "Conventions"). Nothing else in the project may
// run `git worktree add` or `git worktree remove` (qa/worktree.test.ts looks for it).
//
// Why: the mutation checks and the update suite work in a throwaway worktree that borrows the project's `node_modules` (and the
// generated Prisma client) through a junction. On Windows `git worktree remove --force` FOLLOWS a junction and deletes what it
// points to: it emptied the real `node_modules` of the project, twice. So a worktree is removed in this order, always:
//   1. every link (symbolic link or junction) in the worktree is removed as a link, never followed, and none may be left;
//   2. only then is the worktree removed by git, which has nothing left to follow.
// And a worktree is LOCKED from the moment it exists until its links are gone: this script is not the only one that removes worktrees.
// `gh pr merge --delete-branch` runs `git worktree remove` by itself on the worktree that holds the branch, and emptied `node_modules`
// a third time. Git refuses to remove a locked worktree, whoever asks, even with `--force`.
// Whatever the links pointed to is never touched. When a link cannot be removed, or the folder is not a worktree of this
// repository, nothing is deleted and the error says why.
//
//   node qa/worktree.mjs add <dir> [ref] [--link node_modules] [--link src/generated]
//   node qa/worktree.mjs remove <dir>
//
// or, from a script:  import { addWorktree, removeWorktree } from './worktree.mjs'
import { execFileSync } from 'node:child_process';
import {
  existsSync,
  lstatSync,
  mkdirSync,
  readdirSync,
  realpathSync,
  rmSync,
  rmdirSync,
  symlinkSync,
  unlinkSync,
} from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const runGit = (cwd, args) => execFileSync('git', args, { cwd, stdio: 'pipe' }).toString();

/** Shown by git, and by whatever asked it to remove the worktree (`gh` repeats it). */
const LOCK_REASON =
  'it may borrow node_modules through a link: remove it with node qa/worktree.mjs remove';

/** The same folder written two ways (slashes, case on Windows, a short name like EDOUAR~1) compares equal. */
const normalized = (path) => {
  let real = resolve(path);
  try {
    real = realpathSync.native(real);
  } catch {
    /* not there: compared as written */
  }
  const full = real.replace(/\\/g, '/').replace(/\/+$/, '');
  return process.platform === 'win32' ? full.toLowerCase() : full;
};

/** Every symbolic link and junction under `dir`, found without ever going into one. */
export function findLinks(dir) {
  const found = [];
  const walk = (current) => {
    for (const entry of readdirSync(current, { withFileTypes: true })) {
      const path = join(current, entry.name);
      if (entry.isSymbolicLink()) found.push(path);
      else if (entry.isDirectory() && entry.name !== '.git') walk(path);
    }
  };
  walk(dir);
  return found;
}

/** Removes a link as a link: what it points to is not touched. */
function removeLink(path, unlink, rmdir) {
  try {
    unlink(path);
  } catch {
    // A junction is a directory to some systems: rmdir removes the junction itself (never a folder with content).
    try {
      rmdir(path);
    } catch {
      /* checked just below */
    }
  }
  if (lstatExists(path)) throw new Error(`the link ${path} could not be removed`);
}

function lstatExists(path) {
  try {
    lstatSync(path);
    return true;
  } catch {
    return false;
  }
}

/** The folders git knows as worktrees of the repository of `project`. */
function registeredWorktrees(project, git) {
  return git(project, ['worktree', 'list', '--porcelain'])
    .split(/\r?\n\r?\n/)
    .map((record) => record.split(/\r?\n/))
    .filter(([first]) => first.startsWith('worktree '))
    .map(([first, ...rest]) => ({
      path: normalized(first.slice('worktree '.length)),
      locked: rest.some((line) => /^locked\b/.test(line)),
    }));
}

/**
 * Makes a locked worktree of `ref` in `dir` (an empty folder or one that does not exist) and links `links` (paths of the project
 * that a worktree does not have: `node_modules`, `src/generated`) into it. A link whose source does not exist is skipped.
 */
/**
 * @param {string} project
 * @param {string} dir
 * @param {string} [ref]
 * @param {{ links?: string[], git?: (cwd: string, args: string[]) => string }} [options]
 */
export function addWorktree(project, dir, ref = 'HEAD', { links = [], git = runGit } = {}) {
  git(project, ['worktree', 'add', '--lock', '--reason', LOCK_REASON, '--detach', dir, ref]);
  for (const link of links) {
    const source = join(project, link);
    if (!existsSync(source)) continue;
    const target = join(dir, link);
    mkdirSync(dirname(target), { recursive: true });
    symlinkSync(source, target, 'junction');
  }
  return dir;
}

/**
 * Removes the worktree in `dir`: its links first, as links; then the worktree. Refuses (and deletes nothing) a folder that is
 * not a worktree of this repository, the project itself, and a worktree in which a link could not be removed.
 * `git`, `unlink` and `rmdir` are there for the tests.
 */
export function removeWorktree(
  project,
  dir,
  { git = runGit, unlink = unlinkSync, rmdir = rmdirSync } = {},
) {
  if (normalized(dir) === normalized(project))
    throw new Error('that is the project, not a worktree');
  const known = registeredWorktrees(project, git).find(({ path }) => path === normalized(dir));
  if (!known) throw new Error(`${dir} is not a worktree of this repository: nothing was removed`);

  if (existsSync(dir)) {
    for (const link of findLinks(dir)) removeLink(link, unlink, rmdir);
    const left = findLinks(dir);
    if (left.length > 0)
      throw new Error(`links are left in ${dir} (${left.join(', ')}): nothing was removed`);
  }
  // Only now that nothing is left to follow. (A worktree made before the lock existed has none.)
  if (known.locked) git(project, ['worktree', 'unlock', dir]);
  try {
    git(project, ['worktree', 'remove', '--force', dir]);
  } catch (error) {
    // Git can fail on a path Windows finds too long (the cache of a Next.js build): it deletes what it can and stops. The links are
    // gone (checked above), so removing the folder by hand reaches nothing outside it; anything else is still an error.
    if (!existsSync(dir) || findLinks(dir).length > 0) {
      if (existsSync(dir)) git(project, ['worktree', 'lock', '--reason', LOCK_REASON, dir]);
      throw error;
    }
    rmSync(dir, { recursive: true, force: true, maxRetries: 3 });
  }
  git(project, ['worktree', 'prune']);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [command, dir, ...rest] = process.argv.slice(2);
  const project = runGit(process.cwd(), ['rev-parse', '--show-toplevel']).trim();
  if (command === 'add' && dir) {
    const links = [];
    let ref;
    for (let index = 0; index < rest.length; index += 1) {
      if (rest[index] === '--link') links.push(rest[(index += 1)]);
      else ref = rest[index];
    }
    addWorktree(project, dir, ref, { links });
  } else if (command === 'remove' && dir) {
    removeWorktree(project, dir);
  } else {
    console.error('usage: node qa/worktree.mjs add <dir> [ref] [--link path]... | remove <dir>');
    process.exitCode = 2;
  }
}
