import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { CONFIG_FILE_MAX_BYTES, type ProjectContext, readAtRef } from './project.js';
import { readRegularFile, writeRegularFile } from './safe-fs.js';
import type { Finding, Report } from './types.js';

export const BASELINE_FILE = '.launchdoctor-baseline.json';

interface BaselineEntry {
  fingerprint: string;
  id: string;
  file?: string;
}

interface BaselineFile {
  tool: 'launch-doctor';
  version: 1;
  generatedAt: string;
  findings: BaselineEntry[];
}

/**
 * A stable fingerprint: finding id + file + a hash of the trimmed text of the matched line.
 * It doesn't include the line number, so it survives lines moving up or down.
 */
export function fingerprint(ctx: ProjectContext, f: Finding): string {
  const file = f.location?.file ?? '';
  let text = '';
  if (file && f.location?.line) {
    const content = ctx.file(file)?.content;
    if (content) text = content.split(/\r?\n/)[f.location.line - 1]?.trim() ?? '';
  }
  if (!text) text = f.title;
  const hash = createHash('sha256').update(text).digest('hex').slice(0, 16);
  return `${f.id}|${file}|${hash}`;
}

/** The text of a finding's line with whitespace collapsed, or '' when it has no line. */
export function lineContext(ctx: ProjectContext, f: Finding): string {
  const file = f.location?.file;
  const line = f.location?.line;
  if (!file || !line) return '';
  return (ctx.file(file)?.content.split(/\r?\n/)[line - 1] ?? '').trim().replace(/\s+/g, ' ');
}

/** A short stable id from the rule id, the file and the line's text. */
export function findingRef(id: string, file: string, context: string): string {
  return createHash('sha256').update(`${id}\n${file}\n${context}`).digest('hex').slice(0, 8);
}

/**
 * Give every finding its ref. Two findings that would get the same one (same rule, same file, no line) are told
 * apart by their order, which is stable because the checks run in a fixed order.
 */
export function assignRefs(findings: Finding[], contextOf: (f: Finding) => string): void {
  const seen = new Map<string, number>();
  for (const f of findings) {
    const file = f.location?.file ?? '';
    const base = findingRef(f.id, file, contextOf(f));
    const n = seen.get(base) ?? 0;
    seen.set(base, n + 1);
    f.ref = n ? findingRef(f.id, file, `${contextOf(f)}\n#${n}`) : base;
  }
}

/**
 * Fingerprints in the project's baseline file, or null if there is none (or it can't be read).
 * With `configFrom`, the file is read from that git ref instead of the working folder.
 */
export function loadBaseline(root: string, configFrom?: string): Set<string> | null {
  let raw: string | null;
  if (configFrom) {
    raw = readAtRef(root, configFrom, BASELINE_FILE);
  } else {
    // Only a regular file in the project: a symlink or a FIFO counts as no baseline.
    raw = readRegularFile(join(root, BASELINE_FILE), CONFIG_FILE_MAX_BYTES);
  }
  if (raw === null) return null;
  try {
    const data = JSON.parse(raw) as Partial<BaselineFile>;
    return new Set((data.findings ?? []).map((e) => e.fingerprint).filter((f): f is string => typeof f === 'string'));
  } catch {
    return null;
  }
}

/** Save every current finding as the new baseline. Returns how many were saved. */
export function writeBaseline(root: string, report: Report): number {
  const findings = report.categories.flatMap((c) => c.findings).filter((f) => f.fingerprint);
  const data: BaselineFile = {
    tool: 'launch-doctor',
    version: 1,
    generatedAt: report.generatedAt,
    findings: findings.map((f) => ({
      fingerprint: f.fingerprint!,
      id: f.id,
      ...(f.location ? { file: f.location.file } : {}),
    })),
  };
  writeRegularFile(join(root, BASELINE_FILE), `${JSON.stringify(data, null, 2)}\n`);
  return findings.length;
}

/** Mark findings that are in the baseline. Returns how many matched. */
export function applyBaseline(report: Report, baseline: Set<string>): number {
  let matched = 0;
  for (const c of report.categories) {
    for (const f of c.findings) {
      if (f.fingerprint && baseline.has(f.fingerprint)) {
        f.baseline = true;
        matched++;
      } else {
        delete f.baseline;
      }
    }
  }
  report.counts.baseline = matched;
  return matched;
}
