import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { cliEnv } from './helpers.js';

const root = (file: string) => new URL(`../../${file}`, import.meta.url);
const cliSource = readFileSync(root('src/cli.ts'), 'utf8');
const cliDoc = readFileSync(root('docs/cli.md'), 'utf8');
/** The flag table in docs/cli.md (the full CLI reference moved there from the README). */
const flagTable = cliDoc.slice(cliDoc.indexOf('| Flag'), cliDoc.indexOf('**Exit codes**'));
const help = spawnSync(process.execPath, [fileURLToPath(new URL('../src/cli.js', import.meta.url)), '--help'], {
  encoding: 'utf8',
  env: cliEnv({ NO_COLOR: '1' }),
}).stdout;

/** Every flag the argument parser accepts, read from the source. */
const parsedFlags = [
  ...new Set(
    [...cliSource.matchAll(/a === '(-{1,2}[a-z-]+)'|a\.startsWith\('(--[a-z-]+)='\)/g)].map((m) => (m[1] ?? m[2])!),
  ),
].sort();

test('the parser accepts the flags we expect', () => {
  assert.ok(parsedFlags.length >= 19, parsedFlags.join(' '));
  assert.ok(parsedFlags.includes('--history-depth'));
});

test('every flag is listed in --help', () => {
  for (const flag of parsedFlags) {
    assert.match(help, new RegExp(`(^|[\\s,])${flag}(\\s|,|$)`, 'm'), `${flag} is missing from --help`);
  }
});

test('every flag is in the CLI reference table in docs/cli.md', () => {
  const table = flagTable;
  assert.ok(table.length > 500, 'found the table');
  for (const flag of parsedFlags) {
    assert.ok(table.includes(`\`${flag}`), `${flag} is missing from the table in docs/cli.md`);
  }
});

test('--help and docs/cli.md do not mention flags that do not exist', () => {
  // `init` has its own flags, which the main argument parser never sees.
  const initFlags = ['--hooks', '--monitor', '--upgrade', '--mcp'].filter((f) =>
    cliSource.includes(`argv.includes('${f}')`),
  );
  const known = new Set([...parsedFlags, ...initFlags]);
  const helpFlags = [...help.matchAll(/(?:^|\s)(--[a-z][a-z-]+)/gm)].map((m) => m[1]!);
  const table = flagTable;
  const readmeFlags = [...table.matchAll(/`(--[a-z][a-z-]+)/g)].map((m) => m[1]!);
  for (const flag of [...helpFlags, ...readmeFlags]) assert.ok(known.has(flag), `${flag} is documented but not parsed`);
});

test('--help option descriptions line up in one column', () => {
  const block = help.slice(help.indexOf('Options'), help.indexOf('Categories'));
  const rows = block.split('\n').filter((l) => /^\s{4}-/.test(l));
  // "    --flag <value>    Description" or "    -h, --help    Description": where does the description start?
  const descStart = new Set(rows.map((l) => /^(\s*-\S*(?: -\S+)?(?: <[^>]+>)?\s+)/.exec(l)?.[1]?.length ?? -1));
  assert.equal(rows.length >= 17, true);
  assert.equal(descStart.size, 1, `descriptions start at different columns: ${[...descStart].join(', ')}`);
});

test('every relative link in the README and docs/ points to a file that exists', () => {
  const docs = [
    'README.md',
    'CONTRIBUTING.md',
    ...readdirSync(root('docs'))
      .filter((f) => f.endsWith('.md'))
      .map((f) => `docs/${f}`),
  ];
  for (const doc of docs) {
    const text = readFileSync(root(doc), 'utf8');
    for (const m of text.matchAll(/\]\(([^)#\s]+)(?:#[^)]*)?\)/g)) {
      const target = m[1]!;
      if (/^[a-z]+:/i.test(target)) continue;
      const resolved = join(dirname(fileURLToPath(root(doc))), target);
      assert.ok(existsSync(resolved), `${doc} links to ${target}, which does not exist`);
    }
  }
});

test('README links to sections that moved into docs/ point to the new files', () => {
  const readme = readFileSync(root('README.md'), 'utf8');
  const headings = new Set(
    [...readme.matchAll(/^#{2,4} (.+)$/gm)].map((m) =>
      m[1]!
        .toLowerCase()
        .replace(/[^a-z0-9 -]/g, '')
        .replace(/ /g, '-'),
    ),
  );
  for (const m of readme.matchAll(/\]\(#([a-z0-9-]+)\)/g)) {
    assert.ok(headings.has(m[1]!), `README links to #${m[1]}, which is not a heading in the README`);
  }
});

test('the versions pinned in the README match package.json', () => {
  const readme = readFileSync(root('README.md'), 'utf8');
  const { version } = JSON.parse(readFileSync(root('package.json'), 'utf8')) as { version: string };
  const npmPins = [...readme.matchAll(/launch-doctor@(\d+\.\d+\.\d+)/g)].map((m) => m[1]);
  const actionPins = [...readme.matchAll(/SHARAJ379\/Launch-Doctor@v(\d+\.\d+\.\d+)/g)].map((m) => m[1]);
  // If either list is empty, the README's setup lines changed shape: update this test, don't drop the check.
  assert.ok(npmPins.length > 0, 'README has no launch-doctor@x.y.z pin (the MCP command)');
  assert.ok(actionPins.length > 0, 'README has no SHARAJ379/Launch-Doctor@vx.y.z pin (the Action)');
  for (const pin of [...npmPins, ...actionPins]) {
    assert.equal(
      pin,
      version,
      `README pins ${pin}, but package.json is ${version}: update the README's pinned versions`,
    );
  }
});
