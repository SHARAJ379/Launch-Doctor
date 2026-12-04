import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync } from 'node:fs';
import { orderedFindings } from './fixes.js';
import type { Finding, Report } from './types.js';

/** Fix prompt n (1-based, in LAUNCH_FIXES.md order), or null when there is no such prompt. */
export function promptFor(report: Report, n: number): Finding | null {
  return orderedFindings(report)[n - 1] ?? null;
}

interface ClipboardTool {
  name: string;
  args: string[];
  /** The bytes to send on stdin. */
  encode: (text: string) => Buffer;
  env?: NodeJS.ProcessEnv;
}

const utf8 = (text: string) => Buffer.from(text, 'utf8');
// clip.exe reads UTF-8 in the console code page (so "…" breaks), but recognises UTF-16. With a byte order mark
// it would keep the mark as a character, so none is sent.
const utf16 = (text: string) => Buffer.from(text, 'utf16le');

/** The clipboard tools to try on this system, in order. None on a Linux machine without a display. */
export function clipboardTools(platform: NodeJS.Platform, env: NodeJS.ProcessEnv): ClipboardTool[] {
  if (platform === 'win32') return [{ name: 'clip', args: [], encode: utf16 }];
  if (platform === 'darwin') {
    return [{ name: 'pbcopy', args: [], encode: utf8, env: { ...env, LANG: env.LANG || 'en_US.UTF-8' } }];
  }
  const tools: ClipboardTool[] = [];
  if (env.WAYLAND_DISPLAY) tools.push({ name: 'wl-copy', args: [], encode: utf8 });
  if (env.DISPLAY) tools.push({ name: 'xclip', args: ['-selection', 'clipboard'], encode: utf8 });
  return tools;
}

/** Put text on the clipboard with the system's own tool. Returns the tool's name, or null if none worked. */
export function copyToClipboard(
  text: string,
  platform: NodeJS.Platform = process.platform,
  env: NodeJS.ProcessEnv = process.env,
): string | null {
  for (const tool of clipboardTools(platform, env)) {
    const res = spawnSync(tool.name, tool.args, {
      input: tool.encode(text),
      stdio: ['pipe', 'ignore', 'ignore'],
      env: tool.env ?? env,
      timeout: 5000,
      windowsHide: true,
    });
    if (!res.error && res.status === 0) return tool.name;
  }
  return null;
}

/** Files that mark a project in a language whose code Launch Doctor's checks don't read. */
const OTHER_LANGUAGES: [RegExp, string][] = [
  [/^Cargo\.toml$/, 'Rust'],
  [/^(?:pom\.xml|build\.gradle(?:\.kts)?|settings\.gradle(?:\.kts)?)$/, 'Java or Kotlin'],
  [/\.(?:csproj|fsproj|sln)$/, '.NET'],
  [/^pubspec\.yaml$/, 'Flutter (Dart)'],
  [/^Package\.swift$/, 'Swift'],
  [/^mix\.exs$/, 'Elixir'],
  [/^(?:CMakeLists\.txt|meson\.build)$/, 'C or C++'],
];

/** Files that mark a project Launch Doctor does read. */
const SUPPORTED = [
  'package.json',
  'requirements.txt',
  'pyproject.toml',
  'Pipfile',
  'setup.py',
  'manage.py',
  'Gemfile',
  'composer.json',
  'go.mod',
  'index.html',
];

/**
 * { language: 'Rust', marker: 'Cargo.toml' } when the folder is a project in a language Launch Doctor doesn't
 * analyse, with nothing it does (no package.json, no detected stack, no findings to fix). Null otherwise.
 */
export function unsupportedLanguage(root: string, report: Report): { language: string; marker: string } | null {
  if (report.stack.length) return null;
  if (report.categories.some((c) => c.findings.length)) return null;
  if (SUPPORTED.some((f) => existsSync(`${root}/${f}`))) return null;
  let names: string[];
  try {
    names = readdirSync(root);
  } catch {
    return null;
  }
  for (const [re, language] of OTHER_LANGUAGES) {
    const marker = names.find((n) => re.test(n));
    if (marker) return { language, marker };
  }
  return null;
}
