import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { parseConfig } from '../src/config.js';
import { runDoctor } from '../src/index.js';

const IDS = new Set(['hardcoded-localhost']);
const config = (paths: string[], severity: string, id = 'hardcoded-localhost') =>
  JSON.stringify({ overrides: [{ paths, rules: { [id]: { severity } } }] });

function project(files: Record<string, string>): string {
  const dir = mkdtempSync(join(tmpdir(), 'ld-config-'));
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, path)), { recursive: true });
    writeFileSync(join(dir, path), text);
  }
  return dir;
}

const APP = {
  'package.json': JSON.stringify({ name: 'app', dependencies: { react: '19.0.0' } }),
  'src/api.ts': "export const API = 'http://localhost:3000/api';\n",
  'src/a.ts': 'export const a = 1;\n',
  'src/b.ts': 'export const b = 2;\n',
};

const severityOf = async (dir: string, configFrom?: string) => {
  const report = await runDoctor(dir, configFrom ? { configFrom } : {});
  const found = report.categories.flatMap((c) => c.findings).find((f) => f.id === 'hardcoded-localhost');
  return { severity: found?.severity, changed: report.severityChanged ?? 0, critical: report.counts.critical };
};

test('an override changes the severity, and the grade, only under its paths', async () => {
  const dir = project(APP);
  try {
    const plain = await severityOf(dir);
    assert.deepEqual(plain, { severity: 'warning', changed: 0, critical: 0 });

    writeFileSync(join(dir, 'launchdoctor.config.json'), config(['src/**'], 'critical'));
    assert.deepEqual(await severityOf(dir), { severity: 'critical', changed: 1, critical: 1 });

    writeFileSync(join(dir, 'launchdoctor.config.json'), config(['scripts/**'], 'critical'));
    assert.deepEqual(await severityOf(dir), plain);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('--config-from reads the config at the ref, so a change cannot lower its own severities', async () => {
  const dir = project({ ...APP, 'launchdoctor.config.json': config(['src/**'], 'critical') });
  const git = (...args: string[]) =>
    execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.com', ...args], { cwd: dir, stdio: 'pipe' });
  try {
    git('init', '-q');
    git('add', '-A');
    git('commit', '-qm', 'base');
    writeFileSync(join(dir, 'launchdoctor.config.json'), config(['src/**'], 'warning'));
    assert.equal((await severityOf(dir, 'HEAD')).severity, 'critical');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('a config that cannot be applied as written is an error', () => {
  const bad: [string, RegExp][] = [
    ['{', /not valid JSON/],
    ['[]', /JSON object/],
    ['{"rules":{}}', /unknown key "rules"/],
    [config([], 'warning'), /paths must be a list/],
    [config(['src/'], 'off'), /"critical" or "warning"/],
    [config(['src/'], 'warning', 'no-such-rule'), /unknown finding id "no-such-rule"/],
  ];
  for (const [text, message] of bad) assert.throws(() => parseConfig(text, IDS), message, text);
});
