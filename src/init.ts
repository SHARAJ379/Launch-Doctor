import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { version } from './version.js';

/** The same workflow as the README's "CI integration" example. */
export const WORKFLOW_TEMPLATE = `name: Launch Doctor
on: [pull_request]
jobs:
  check:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v7
      - uses: actions/setup-node@v7
        with:
          node-version: 22
      - run: npx launch-doctor --ci
`;

export const IGNORE_TEMPLATE = `# .launchdoctorignore: things Launch Doctor should leave alone.
# One entry per line. Lines starting with # are comments.

# Finding ids (each fix in LAUNCH_FIXES.md shows its id). For example:
# no-error-tracking
# no-account-deletion

# Folders or files to skip (anything with / * or . is a path):
# legacy/
# scripts/seed.ts
# **/*.fixture.ts

# To silence one finding in one place, add a comment on that line or the line above:
#   // launch-doctor-ignore stripe-test-key
`;

export const MONITOR_WORKFLOW = '.github/workflows/launch-doctor-monitor.yml';

/**
 * The package spec the monitor runs: at least this version (it needs --record), and no newer major (or, before
 * 1.0, minor) version unless you change it, like the hooks.
 */
export function monitorPackage(): string {
  const [major, minor, patch] = version().split(/[.-]/);
  return `launch-doctor@^${major}.${minor}.${patch}`;
}

/**
 * `init --monitor`: re-check the project every week and keep the grade history and the badge up to date.
 *
 * - The project scan runs with --record and --ci, so a new critical problem fails the run and GitHub emails you.
 * - With the repository variable LAUNCH_DOCTOR_URL set, the deployed site is checked too (the URL is passed through
 *   an environment variable, never pasted into the script).
 * - The updated .launchdoctor/grades.json and badge.svg are committed back, even when a check failed, so the
 *   history shows the bad weeks as well. Pushes made with the workflow's token don't start other workflows.
 */
export function monitorTemplate(): string {
  const pkg = monitorPackage();
  return `name: Launch Doctor monitor

# Re-checks this project every Monday, saves the grade to .launchdoctor/grades.json, redraws the
# README badge (.launchdoctor/badge.svg) and commits both. A critical problem fails the run, so
# GitHub emails you. To also check your deployed site, add a repository variable named
# LAUNCH_DOCTOR_URL (Settings > Secrets and variables > Actions > Variables).
on:
  schedule:
    - cron: '17 6 * * 1'
  workflow_dispatch:

permissions:
  contents: write # commit the grade history and the badge

concurrency:
  group: launch-doctor-monitor
  cancel-in-progress: false

jobs:
  monitor:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v7
      - uses: actions/setup-node@v7
        with:
          node-version: 22
      - name: Check the project
        run: npx --yes "${pkg}" --record --ci
      - name: Check the deployed site
        if: \${{ !cancelled() && vars.LAUNCH_DOCTOR_URL != '' }}
        env:
          LAUNCH_DOCTOR_URL: \${{ vars.LAUNCH_DOCTOR_URL }}
        run: npx --yes "${pkg}" scan "$LAUNCH_DOCTOR_URL" --ci --no-file
      - name: Commit the grade history and the badge
        if: \${{ !cancelled() }}
        run: |
          git add -- .launchdoctor/grades.json .launchdoctor/badge.svg || exit 0
          if git diff --cached --quiet; then
            echo "The grade history is unchanged."
            exit 0
          fi
          git -c user.name="github-actions[bot]" \\
            -c user.email="41898282+github-actions[bot]@users.noreply.github.com" \\
            commit -m "Launch Doctor: record this week's grade"
          git push
`;
}

export interface InitResult {
  created: string[];
  skipped: string[];
}

/**
 * Create the starter files in `root`, or with `monitor` only the weekly monitoring workflow. Existing files are
 * never overwritten.
 */
export function runInit(root: string, { monitor = false } = {}): InitResult {
  const files: [string, string][] = monitor
    ? [[MONITOR_WORKFLOW, monitorTemplate()]]
    : [
        ['.launchdoctorignore', IGNORE_TEMPLATE],
        ['.github/workflows/launch-doctor.yml', WORKFLOW_TEMPLATE],
      ];
  const result: InitResult = { created: [], skipped: [] };
  for (const [rel, content] of files) {
    const full = join(root, rel);
    if (existsSync(full)) {
      result.skipped.push(rel);
      continue;
    }
    mkdirSync(dirname(full), { recursive: true });
    writeFileSync(full, content, { flag: 'wx' });
    result.created.push(rel);
  }
  return result;
}
