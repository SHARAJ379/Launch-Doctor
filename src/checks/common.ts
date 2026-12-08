import { isCodeFile, isTestPath, type Match, type ProjectContext, type SourceFile } from '../project.js';

export { isRouteLike } from '../project.js';

import type { CheckOutput, Location } from '../types.js';

export function emptyOutput(): CheckOutput {
  return { applicable: true, findings: [], passed: [], manual: [] };
}

export function notApplicable(note: string): CheckOutput {
  return { applicable: false, note, findings: [], passed: [], manual: [] };
}

export function at(m: Match): Location {
  return { file: m.file.path, line: m.line };
}

/** "src/app.ts (line 4)": for sentences and prompts. */
export function where(loc?: Location): string {
  if (!loc) return '';
  return loc.line ? `${loc.file} (line ${loc.line})` : loc.file;
}

/** "src/app.ts:4": for lists and headings (clickable in most editors). */
export function shortWhere(loc?: Location): string {
  if (!loc) return '';
  return loc.line ? `${loc.file}:${loc.line}` : loc.file;
}

/** App code we care about: real source files, not tests. */
export const appCode = (f: SourceFile): boolean => isCodeFile(f) && !isTestPath(f.path);

/** App code that runs on the server. */
export function serverCode(ctx: ProjectContext) {
  return (f: SourceFile): boolean => appCode(f) && !ctx.isClient(f);
}

/** App code that runs in the browser. */
export function clientCode(ctx: ProjectContext) {
  return (f: SourceFile): boolean => appCode(f) && ctx.isClient(f);
}

/** Said by every fix prompt that changes the database. */
export const NEW_MIGRATION =
  'Put the change in a new SQL migration, and never edit a migration that has already been applied: it does not run again, so the live database would not change.';

/**
 * A rule shows at most `shown` findings. When there are more, the last one says how many, and its fix prompt names
 * them, so nothing is left out without saying so.
 */
export function noteCut(out: CheckOutput, id: string, shown: number, all: readonly string[]): void {
  const rest = all.slice(shown);
  const last = out.findings.filter((f) => f.id === id).pop();
  if (!rest.length || !last) return;
  const more = ` (and ${rest.length} more)`;
  last.title += more;
  if (last.display) last.display = { ...last.display, title: last.display.title + more };
  last.fixPrompt += `\nThe same problem is also here, so fix these too: ${rest.join('; ')}.`;
}
