// Mutation check on the PRODUCTION IMAGE: break a guard of the application, build the image from a dedicated worktree, start
// a platform with it, and see whether the access matrix notices. Like qa/mutate.mjs, nothing here touches the working
// tree of the project (docs/architecture.md): the worktree is made from HEAD (commit first), reset as a whole between
// mutations and removed at the end, by qa/worktree.mjs and by nothing else. A mutation costs one image build (a few minutes).
//
//   node qa/mutate-image.mjs <mutations.json> [name filter]
// The suite that must notice is the access matrix, or what MUTATION_RUN says (the attacks: `MUTATION_RUN="qa/security/run.ts"`).
// MUTATION_PART=2/3 plays one mutation in three, from the second: the parts of a list that one machine has no time for run on several.
// mutations.json: [[name, file, find, replace, variant?], ...]  (variant: the platform variant to play, default events-enabled)
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { addWorktree, removeWorktree } from './worktree.mjs';

const PROJECT = execFileSync('git', ['rev-parse', '--show-toplevel']).toString().trim();
const [file, only] = process.argv.slice(2);
const [part, parts] = (process.env.MUTATION_PART ?? '1/1').split('/').map(Number);
if (!(part >= 1 && part <= parts)) throw new Error('MUTATION_PART is like 2/3');
const mutations = JSON.parse(readFileSync(file, 'utf8')).filter(
  (_, index) => index % parts === part - 1,
);

const wt = join(mkdtempSync(join(tmpdir(), 'bde-image-mutations-')), 'tree');
const git = (...args) => execFileSync('git', args, { cwd: wt, stdio: 'pipe' }).toString();
addWorktree(PROJECT, wt, 'HEAD');

const run = (command, args, options = {}) =>
  spawnSync(command, args, {
    cwd: PROJECT,
    shell: false,
    encoding: 'utf8',
    env: { ...process.env, MSYS_NO_PATHCONV: '1' },
    ...options,
  });

let survived = 0;
try {
  for (const [name, path, find, replace, variant = 'events-enabled'] of mutations) {
    if (only && !name.includes(only)) continue;
    const target = join(wt, path);
    const original = readFileSync(target, 'utf8');
    if (!original.includes(find)) {
      console.log(`?? ${name}: the text to break is not in ${path}`);
      survived += 1;
      continue;
    }
    writeFileSync(
      target,
      original.replace(find, () => replace),
    );
    const build = run('docker', ['build', '-q', '-t', 'bde-mutant', wt]);
    git('reset', '--hard', 'HEAD');
    if (build.status !== 0) {
      console.log(`?? ${name}: the image did not build\n${(build.stderr || '').slice(-400)}`);
      survived += 1;
      continue;
    }
    const up = run('sh', ['qa/platform.sh', 'up', '--image', 'bde-mutant', '--variant', variant]);
    let killed = false;
    let detail = '';
    if (up.status !== 0) {
      detail = ' (the platform did not start)';
      killed = true;
    } else {
      const env = Object.fromEntries(
        run('sh', ['qa/platform.sh', 'env'])
          .stdout.split('\n')
          .flatMap((line) => {
            const match = /^export (\w+)='?([^']*)'?$/.exec(line);
            return match ? [[match[1], match[2]]] : [];
          }),
      );
      const suite = process.env.MUTATION_RUN?.split(' ') ?? [
        'qa/access/run.ts',
        '--variant',
        variant,
      ];
      const result = run('npx', ['tsx', ...suite], {
        shell: true,
        env: { ...process.env, ...env },
      });
      killed = result.status !== 0;
      detail = killed
        ? ` (${(result.stderr || '').split('\n').filter((line) => line.startsWith('✗')).length} cells)`
        : '';
    }
    run('sh', ['qa/platform.sh', 'down']);
    if (!killed) survived += 1;
    console.log(`${killed ? 'killed  ' : 'SURVIVED'}  ${name}${detail}`);
  }
} finally {
  removeWorktree(PROJECT, wt);
}
console.log(`\n${survived} surviving mutation(s)`);
process.exitCode = survived ? 1 : 0;
