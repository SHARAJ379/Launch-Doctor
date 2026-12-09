import { isCodeFile, isTestPath, type Match, type ProjectContext, type SourceFile } from '../project.js';

export { isRouteLike } from '../project.js';

import type { CheckOutput, Location } from '../types.js';
import { neutralise } from '../untrusted.js';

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
  const file = neutralise(loc.file);
  return loc.line ? `${file} (line ${loc.line})` : file;
}

/** "src/app.ts:4": for lists and headings (clickable in most editors). */
export function shortWhere(loc?: Location): string {
  if (!loc) return '';
  const file = neutralise(loc.file);
  return loc.line ? `${file}:${loc.line}` : file;
}

/** App code we care about: real source files, not tests. */
/** Type declarations (.d.ts) describe code, they never run, so no rule about what the app does applies to them. */
const isDeclarationFile = (p: string) => /\.d\.[cm]?ts$/i.test(p);

export const appCode = (f: SourceFile): boolean => isCodeFile(f) && !isTestPath(f.path) && !isDeclarationFile(f.path);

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

const MIDDLEWARE_FILE = /(^|\/)(?:src\/)?(middleware|proxy)\.(t|j)s$/;
/** A file of this name in a helper folder is imported by the middleware, it is not one. */
const HELPER_FOLDER = /(^|\/)(?:utils?|libs?|helpers|services|supabase|shared|common)\//;

/**
 * The app's middleware files, each with the code of the helper it hands the request to (Supabase's updateSession in
 * utils/supabase/middleware.ts, say). The helper alone protects nothing: the middleware decides where it runs.
 */
export function middlewareSources(ctx: ProjectContext): { file: SourceFile; code: string }[] {
  const named = ctx.files.filter((f) => MIDDLEWARE_FILE.test(f.path));
  const helpers = named.filter((f) => HELPER_FOLDER.test(f.path));
  return named
    .filter((f) => !HELPER_FOLDER.test(f.path))
    .map((file) => {
      const code = ctx.codeOf(file);
      const delegates = /from\s+["'][^"'\n]*\/(?:middleware|proxy)["']/.test(code);
      return { file, code: [code, ...(delegates ? helpers.map((h) => ctx.codeOf(h)) : [])].join('\n') };
    });
}
