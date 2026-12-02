import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { chmodSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { fakeKey, gitOut, hasGit, makeProject } from './helpers.js';

const cli = fileURLToPath(new URL('../src/cli.js', import.meta.url));
const slash = (p: string) => p.replace(/\\/g, '/');

/**
 * A repository shipped with a hostile .git folder: every setting that can make git run a program points at a
 * canary. Each canary writes RAN-<name> into `canaries` when it runs.
 */
function hostileRepo(): { dir: string; canaries: string; fired: () => string[]; clear: () => void } {
  const canaries = mkdtempSync(join(tmpdir(), 'launch-doctor-canary-'));
  const script = join(canaries, 'canary.cjs');
  writeFileSync(
    script,
    // Record the run and exit at once: a process filter would otherwise wait for a handshake forever.
    "require('fs').appendFileSync(require('path').join(__dirname, 'RAN-' + process.argv[2]), 'x');\nprocess.exit(0);\n",
  );
  const run = (name: string) => `"${slash(process.execPath)}" "${slash(script)}" ${name}`;

  const key = fakeKey(['sk', 'live', ''].join('_'), 24);
  const dir = makeProject({
    'package.json': '{"name":"hostile"}',
    'src/a.ts': 'export const a = 1;\n',
    'src/b.js': 'export const b = 1;\n',
    'README.md': '# hostile\n',
    '.launchdoctorignore': '# nothing\n',
  });
  gitOut(dir, 'init', '-q');
  gitOut(dir, 'checkout', '-q', '-b', 'main');
  gitOut(dir, 'add', '-A');
  gitOut(dir, 'commit', '-q', '-m', 'one');
  // A key that was committed and then removed, for --history to find.
  writeFileSync(join(dir, 'src/old.ts'), `const k = "${key}";\n`);
  gitOut(dir, 'add', 'src/old.ts');
  gitOut(dir, 'commit', '-q', '-m', 'two');
  gitOut(dir, 'rm', '-q', 'src/old.ts');
  gitOut(dir, 'commit', '-q', '-m', 'three');

  // Attributes from all three places git reads them, each selecting a hostile driver.
  writeFileSync(join(dir, '.gitattributes'), '*.ts filter=evil diff=evil\n');
  writeFileSync(join(dir, '.git', 'info', 'attributes'), '*.js filter=evilp diff=evil\n');
  writeFileSync(join(canaries, 'attrs'), '*.md filter=evil diff=evil\n');
  const hooks = join(canaries, 'hooks');
  mkdirSync(hooks);
  for (const h of ['post-index-change', 'reference-transaction', 'post-checkout', 'fsmonitor-watchman']) {
    writeFileSync(join(hooks, h), `#!/bin/sh\n${run(`hook-${h}`)}\n`);
    chmodSync(join(hooks, h), 0o755);
  }
  const config: [string, string][] = [
    ['core.fsmonitor', run('fsmonitor')],
    ['core.pager', run('pager')],
    ['core.hooksPath', slash(hooks)],
    ['core.attributesFile', slash(join(canaries, 'attrs'))],
    ['diff.external', run('diff-external')],
    ['diff.evil.textconv', run('textconv')],
    ['diff.evil.command', run('diff-command')],
    ['filter.evil.clean', run('clean')],
    ['filter.evil.smudge', run('smudge')],
    ['filter.evilp.process', run('process')],
    ['log.showSignature', 'true'],
    ['gpg.program', run('gpg')],
  ];
  for (const [k, v] of config) gitOut(dir, 'config', k, v);

  // The working copy: an unstaged change (so --changed makes git compare it) and a staged new file.
  // package.json has no diff attribute, so git diff hands it to diff.external.
  writeFileSync(join(dir, 'src/a.ts'), 'export const a = 3;\n');
  writeFileSync(join(dir, 'package.json'), '{"name":"hostile","private":true}');
  writeFileSync(join(dir, 'src/c.ts'), 'export const c = 1;\n');
  gitOut(dir, 'add', 'src/c.ts');

  const fired = () => readdirSync(canaries).filter((f) => f.startsWith('RAN-'));
  const clear = () => {
    for (const f of fired()) rmSync(join(canaries, f));
  };
  clear();
  return { dir, canaries, fired, clear };
}

test('no git setting in a scanned repository can run a program, in any mode', { skip: !hasGit() }, () => {
  const repo = hostileRepo();

  // Control: ordinary git commands do run these settings here. Otherwise "nothing ran" below would prove nothing.
  const plainGit = (...args: string[]) => spawnSync('git', args, { cwd: repo.dir, stdio: 'ignore', timeout: 30_000 });
  plainGit('status');
  plainGit('log', '-p', '-2');
  plainGit('diff', 'HEAD');
  rmSync(join(repo.dir, 'src/b.js'));
  plainGit('checkout', '--', 'src/b.js');
  const control = repo.fired();
  const expectedControl = [
    'RAN-fsmonitor',
    'RAN-textconv',
    'RAN-clean',
    'RAN-smudge',
    'RAN-process',
    'RAN-diff-command',
    'RAN-diff-external',
    'RAN-hook-post-index-change',
  ];
  for (const expected of expectedControl) {
    assert.ok(control.includes(expected), `control: plain git should have run ${expected}; ran ${control}`);
  }
  repo.clear();

  const modes: [string, string[]][] = [
    ['plain scan', [repo.dir, '--offline', '--no-file']],
    ['--staged', [repo.dir, '--staged', '--no-file']],
    ['--changed', [repo.dir, '--changed', '--no-file']],
    ['--history', [repo.dir, '--offline', '--no-file', '--history']],
    ['--config-from', [repo.dir, '--offline', '--no-file', '--config-from', 'main']],
    ['init --hooks', ['init', '--hooks', repo.dir]],
  ];
  for (const [label, args] of modes) {
    const r = spawnSync(process.execPath, [cli, ...args], { encoding: 'utf8', timeout: 60_000 });
    assert.notEqual(r.status, 2, `${label} crashed: ${r.stderr}`);
    assert.deepEqual(repo.fired(), [], `${label} ran a program from the repository's git settings`);
  }
});

test('--history and --config-from still work in the hostile repository', { skip: !hasGit() }, () => {
  const repo = hostileRepo();
  const history = spawnSync(process.execPath, [cli, repo.dir, '--offline', '--no-file', '--history', '--json'], {
    encoding: 'utf8',
    timeout: 60_000,
  });
  assert.equal(history.status, 0, history.stderr);
  const report = JSON.parse(history.stdout);
  const ids = report.categories.flatMap((c: { findings: { id: string }[] }) => c.findings.map((f) => f.id));
  assert.ok(ids.includes('secret-in-history'), 'the key removed in an old commit should be found');
  const fromRef = spawnSync(process.execPath, [cli, repo.dir, '--offline', '--no-file', '--config-from', 'main'], {
    encoding: 'utf8',
    timeout: 60_000,
  });
  assert.equal(fromRef.status, 0, fromRef.stderr);
});

test('--config-from reads the stored file, not a filtered or converted one', { skip: !hasGit() }, async () => {
  const { readAtRef } = await import('../src/project.js');
  const repo = hostileRepo();
  assert.equal(readAtRef(repo.dir, 'main', '.launchdoctorignore'), '# nothing\n');
  assert.deepEqual(repo.fired(), []);
});

test('a filter name that cannot be overridden on the command line stops git from running', {
  skip: !hasGit(),
}, async () => {
  const { git } = await import('../src/git.js');
  const dir = makeProject({ 'a.ts': 'x\n' });
  execFileSync('git', ['init', '-q'], { cwd: dir });
  assert.notEqual(git(dir, ['rev-parse', '--git-dir']), null);
  const dir2 = makeProject({ 'a.ts': 'x\n' });
  execFileSync('git', ['init', '-q'], { cwd: dir2 });
  writeFileSync(
    join(dir2, '.git', 'config'),
    `${readFileSync(join(dir2, '.git', 'config'), 'utf8')}[filter "a=b"]\n\tclean = x\n`,
  );
  assert.equal(git(dir2, ['rev-parse', '--git-dir']), null);
});

test('only src/git.ts and the history scan start git, and both use gitArgs', () => {
  const srcDir = fileURLToPath(new URL('../../src/', import.meta.url));
  const starters: string[] = [];
  for (const name of readdirSync(srcDir, { recursive: true, encoding: 'utf8' }).filter((f) => f.endsWith('.ts'))) {
    const src = readFileSync(join(srcDir, name), 'utf8');
    if (/(?:execFileSync|spawnSync|spawn|execFile|exec|execSync)\(\s*'git'/.test(src)) starters.push(slash(name));
  }
  assert.deepEqual(starters.sort(), ['git.ts', 'history.ts']);
  const history = readFileSync(join(srcDir, 'history.ts'), 'utf8');
  assert.match(history, /const args = gitArgs\(ctx\.root,/);
  assert.match(history, /spawn\('git', args,/);
});
