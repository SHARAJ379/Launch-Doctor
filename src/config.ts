import { join } from 'node:path';
import { decodeText } from './decode.js';
import { compileIgnore, type IgnoreRule, matchesIgnore } from './ignore.js';
import { assertConfigRef, CONFIG_FILE_MAX_BYTES, readAtRef } from './project.js';
import { readRegularFile } from './safe-fs.js';
import { stripControl } from './sanitize.js';
import type { Finding, Severity } from './types.js';

export const CONFIG_FILE = 'launchdoctor.config.json';
/** More than any real project needs; a bigger config is refused so it can't slow every scan down. */
const MAX_OVERRIDES = 100;
const MAX_PATHS = 100;

export interface SeverityOverride {
  paths: IgnoreRule[];
  rules: Map<string, Severity>;
}

const isObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);

function fail(why: string): never {
  throw new Error(`${CONFIG_FILE}: ${stripControl(why)}`);
}

function onlyKeys(value: Record<string, unknown>, allowed: string[], where: string): void {
  const extra = Object.keys(value).find((k) => !allowed.includes(k));
  if (extra !== undefined) fail(`${where} has an unknown key "${extra}" (allowed: ${allowed.join(', ')})`);
}

/** The overrides in the text of a config file. Anything it can't apply exactly as written is an error. */
export function parseConfig(
  text: string,
  knownIds: ReadonlySet<string>,
  raiseOnly: ReadonlySet<string>,
): SeverityOverride[] {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    fail('is not valid JSON');
  }
  if (!isObject(data)) fail('must hold a JSON object');
  onlyKeys(data, ['overrides'], 'the file');
  const list = data.overrides ?? [];
  if (!Array.isArray(list) || list.length > MAX_OVERRIDES)
    fail(`"overrides" must be a list of at most ${MAX_OVERRIDES}`);
  return list.map((entry, i) => {
    const where = `overrides[${i}]`;
    if (!isObject(entry)) fail(`${where} must be an object`);
    onlyKeys(entry, ['paths', 'rules'], where);
    const { paths, rules } = entry;
    if (!Array.isArray(paths) || !paths.length || paths.length > MAX_PATHS)
      fail(`${where}.paths must be a list of 1 to ${MAX_PATHS} patterns`);
    if (!paths.every((p): p is string => typeof p === 'string' && !!p.trim() && !/[\r\n]/.test(p)))
      fail(`${where}.paths must hold non-empty, one-line patterns`);
    if (!isObject(rules) || !Object.keys(rules).length) fail(`${where}.rules must name at least one rule`);
    const out = new Map<string, Severity>();
    for (const [id, rule] of Object.entries(rules)) {
      if (!knownIds.has(id)) fail(`${where}.rules has an unknown finding id "${id}"`);
      if (!isObject(rule)) fail(`${where}.rules["${id}"] must be an object`);
      onlyKeys(rule, ['severity'], `${where}.rules["${id}"]`);
      if (rule.severity !== 'critical' && rule.severity !== 'warning')
        fail(`${where}.rules["${id}"].severity must be "critical" or "warning"`);
      // Otherwise a few lines of config would turn a leaked key into something --ci lets through.
      if (rule.severity === 'warning' && raiseOnly.has(id))
        fail(`${where}.rules["${id}"]: secret and key findings can be raised to "critical", never lowered`);
      out.set(id, rule.severity);
    }
    return { paths: compileIgnore(paths.join('\n')), rules: out };
  });
}

/** Reads the project's config, from the git ref when one is given so a pull request can't lower its own severities. */
export function readOverrides(
  root: string,
  ref: string | undefined,
  knownIds: ReadonlySet<string>,
  raiseOnly: ReadonlySet<string>,
): SeverityOverride[] {
  let text: string | null;
  if (ref) {
    assertConfigRef(root, ref);
    text = readAtRef(root, ref, CONFIG_FILE);
  } else {
    text = readRegularFile(join(root, CONFIG_FILE), CONFIG_FILE_MAX_BYTES, (bytes) => decodeText(bytes)?.text ?? null);
  }
  return text === null ? [] : parseConfig(text, knownIds, raiseOnly);
}

/**
 * The findings with the severity the config gives their file; a later override wins. A finding about the whole
 * project has no file and keeps its severity. `changed` counts the findings that ended up different.
 */
export function applyOverrides(findings: Finding[], overrides: SeverityOverride[]) {
  let changed = 0;
  const out = findings.map((f) => {
    const file = f.location?.file;
    if (!file) return f;
    let severity = f.severity;
    for (const o of overrides) {
      const next = o.rules.get(f.id);
      if (next && matchesIgnore(o.paths, file)) severity = next;
    }
    if (severity === f.severity) return f;
    changed++;
    return { ...f, severity };
  });
  return { findings: out, changed };
}
