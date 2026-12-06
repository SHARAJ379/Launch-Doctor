import type { Report } from './types.js';

/**
 * What Launch Doctor cannot see, one entry for each bullet of the README section "What it cannot do", with a rule for
 * when it applies to a scan. The MCP tool `coverage` shows the entries that apply, so a clean result is not read as
 * "everything is fine". test/coverage.test.ts checks both ways that this table and the README section match: a bullet
 * with no entry, or an entry whose phrase is not in the README, fails the build. The README is not read at run time.
 */

export interface BlindSpotContext {
  report: Report;
  /** Ids of the categories that ran (not skipped, not "not applicable", not crashed). */
  ran: Set<string>;
  /** Text files read, by extension; null when the report has no counters. */
  languages: Map<string, number> | null;
}

export interface BlindSpot {
  id: string;
  /** What the person is told: short, and the same claim as the README, never a bigger one. */
  text: string;
  /** A phrase of the README bullet this entry restates (without the Markdown marks `` ` `` and `*`). */
  readme: string;
  applies(c: BlindSpotContext): boolean;
}

const always = () => true;
/** Does the project have files with one of these extensions? Unknown (no counters) counts as yes. */
const hasFiles = (c: BlindSpotContext, exts: string[]) =>
  c.languages === null || exts.some((e) => (c.languages?.get(e) ?? 0) > 0);

export const BLIND_SPOTS: BlindSpot[] = [
  {
    id: 'fast-mode',
    text: 'This scan covered only the files that changed, not the whole project: project-wide problems and problems caused by a change in another file are not reported.',
    readme: 'report only on the files that changed',
    applies: (c) => c.report.partial !== undefined,
  },
  {
    id: 'production-settings',
    text: 'Production environment variables (Vercel, Netlify, Render and others) are invisible, so a wrong key, a malformed URL or a bad model name in production is not caught.',
    readme: 'Production environment variables (Vercel, Netlify, Render and others) are invisible',
    applies: always,
  },
  {
    id: 'dashboard-settings',
    text: 'Settings made in the Supabase, Firebase or Stripe dashboards are invisible. Tables created in the Supabase dashboard cannot be checked for Row Level Security from the code, so you only get a reminder.',
    readme: 'Settings made in the Supabase, Firebase or Stripe dashboards are invisible',
    applies: always,
  },
  {
    id: 'not-run',
    text: 'It does not run your app, call your API or read your logs, so errors that only happen at runtime are not found.',
    readme: "It doesn't run your app, call your API or read your logs",
    applies: always,
  },
  {
    id: 'access-depth',
    text: 'The access checks look for specific, common patterns, one handler at a time. A sign-in check, an owner filter or a permission check done where they cannot see it (a shared data layer, a database rule set in a dashboard) can cause a false alarm, and a handler that checks the wrong thing can pass.',
    readme: 'look for specific, common patterns, not every way access control can fail',
    applies: (c) => c.ran.has('access'),
  },
  {
    id: 'code-vulnerabilities',
    text: 'It does not look for XSS, SQL injection, CSRF, SSRF or similar code-level vulnerabilities.',
    readme: "It doesn't look for XSS, SQL injection, CSRF, SSRF or similar code-level vulnerabilities",
    applies: always,
  },
  {
    id: 'dependencies',
    text: 'It does not check your dependencies for known vulnerabilities: use npm audit, pip-audit or Dependabot.',
    readme: "It doesn't check your dependencies for known vulnerabilities",
    applies: always,
  },
  {
    id: 'not-a-pentest',
    text: 'It is not a penetration test, and its legal-page checks are reminders, not legal advice.',
    readme: 'It is not a penetration test',
    applies: always,
  },
  {
    id: 'patterns',
    text: 'Logins, rate limiters and webhook checks are recognised by common names and libraries, so code written in an unusual way can be reported as missing (a false alarm) and code that only looks right can pass (a miss).',
    readme: 'Logins, rate limiters and webhook checks are recognised by common names and libraries',
    applies: always,
  },
  {
    id: 'route-depth',
    text: 'Route analysis follows local imports 2 levels deep; dynamic imports and unusual route shapes may not be followed.',
    readme: 'Route analysis follows local imports 2 levels deep',
    applies: (c) => c.ran.has('access') || c.ran.has('costs'),
  },
  {
    id: 'api-only-legal',
    text: 'API-only backends can get legal-page warnings (privacy policy, terms) that may not apply to them.',
    readme: 'API-only backends can get legal-page warnings',
    applies: (c) => c.ran.has('legal'),
  },
  {
    id: 'tiny-project',
    text: 'A folder with very little code (for example only a README) can get an A, because there was nothing to find.',
    readme: 'A folder with very little code',
    applies: (c) => c.report.filesScanned < 5,
  },
  {
    id: 'stack-deepest',
    text: 'JavaScript and TypeScript web apps (Next.js, Vite/React, Express and similar, with Supabase, Firebase, Prisma, Stripe, Razorpay and the common AI and email providers) are covered the deepest.',
    readme: 'Deepest:',
    applies: (c) =>
      hasFiles(c, ['.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs', '.mts', '.cts', '.vue', '.svelte', '.astro']),
  },
  {
    id: 'stack-python',
    text: 'Python (FastAPI, Flask, Django) is covered for secrets, AI costs, Stripe webhooks, Supabase and the web-app checks, less deeply than JavaScript and TypeScript.',
    readme: 'Good:',
    applies: (c) => hasFiles(c, ['.py']),
  },
  {
    id: 'stack-mobile',
    text: 'Expo and React Native apps get mobile versions of the checks. Gradle and Xcode project files are not read, and native Swift, Kotlin and Java code is not scanned at all.',
    readme: 'Mobile (new in 0.3.0):',
    applies: (c) => c.report.stack.some((s) => /expo|react native/i.test(s)),
  },
  {
    id: 'stack-basic',
    text: 'Ruby, PHP and Go are scanned for hard-coded secrets and a few patterns, but their frameworks and dependency files are not understood.',
    readme: 'Basic:',
    applies: (c) => hasFiles(c, ['.rb', '.php', '.go']),
  },
  {
    id: 'skipped-folders',
    text: 'Dependency and build folders (node_modules, dist, build, out, coverage, vendor, venv, target, generated and a few others) and hidden folders other than .github are not read.',
    readme: 'node_modules, dist, build, out, coverage, vendor, venv, target, generated',
    applies: always,
  },
  {
    id: 'skipped-files',
    text: 'Files over 1 MB, minified .min.js files, source maps and binary files are not read.',
    readme: 'Files over 1 MB, minified .min.js files, source maps and binary files',
    applies: always,
  },
  {
    id: 'skipped-limits',
    text: 'Everything after the first 20,000 files, or after 128 MB of text in total, is not read.',
    readme: 'Everything after the first 20,000 files, or after 128 MB of text in total',
    applies: (c) => c.report.truncated || c.report.byteLimitReached === true,
  },
  {
    id: 'skipped-special',
    text: 'Symlinks, FIFOs and other special files are not read.',
    readme: 'Symlinks, FIFOs and other special files',
    applies: always,
  },
];
