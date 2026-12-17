import { argsOf } from '../express.js';
import type { ProjectContext, SourceFile } from '../project.js';
import { matchBracket } from '../routes.js';
import type { CheckOutput } from '../types.js';
import { noteCut, where } from './common.js';

const MAX = 5;

interface Hit {
  index: number;
  /** The server answers with the caller's own origin, so browsers allow the request. */
  reflects: boolean;
}

function jsHit(code: string): Hit | null {
  if (/["'](?:cors|@fastify\/cors|@koa\/cors|hono\/cors)["']/.test(code)) {
    for (const m of code.matchAll(/(?<![\w$.])cors\s*\(|\.register\s*\(\s*\w*[cC]ors\w*\s*,/g)) {
      const open = code.indexOf('(', m.index);
      const close = matchBracket(code, open);
      if (close === -1) continue;
      const options = argsOf(code, open, close).find((a) => a.text.startsWith('{'))?.text;
      if (!options || options.includes('...') || !/\bcredentials\s*:\s*true\b/.test(options)) continue;
      const origin = /\borigin\s*:\s*(true|["'`]\*["'`])\s*(?=[,}])/.exec(options)?.[1];
      if (origin) return { index: m.index, reflects: origin === 'true' };
    }
  }
  if (!/Access-Control-Allow-Credentials["'`]?\s*[,:]\s*["'`]?true/i.test(code)) return null;
  const echo =
    /Access-Control-Allow-Origin["'`]?\s*[,:]\s*(?:req(?:uest)?\s*\.\s*(?:headers\s*(?:\.\s*origin\b|\[\s*["']origin["']\s*\]|\.\s*get\s*\(\s*["']origin["']\s*\))|header\s*\(\s*["']origin["']\s*\)))/i.exec(
      code,
    );
  // Any sign that the origin is compared with something first: we can't tell that it is wrong.
  if (!echo || /\.(?:includes|has|indexOf|test|some|match|startsWith|endsWith)\s*\(|[!=]==?/.test(code)) return null;
  return { index: echo.index, reflects: true };
}

function pyHit(code: string): Hit | null {
  for (const m of code.matchAll(/\bCORSMiddleware\b/g)) {
    const call = code.slice(m.index, m.index + 800);
    const end = call.search(/^\s*\)/m);
    const args = end === -1 ? call.split('\n')[0]! : call.slice(0, end);
    if (/allow_origins\s*=\s*\[\s*["']\*["']\s*\]/.test(args) && /allow_credentials\s*=\s*True\b/.test(args))
      return { index: m.index, reflects: true };
  }
  // Top-level settings only: an indented one is inside "if DEBUG:" or similar.
  const all = /^(?:CORS_ALLOW_ALL_ORIGINS|CORS_ORIGIN_ALLOW_ALL)\s*=\s*True\b/m.exec(code);
  if (all && /^CORS_ALLOW_CREDENTIALS\s*=\s*True\b/m.test(code)) return { index: all.index, reflects: true };
  return null;
}

/** CORS that allows every website and also lets it send the visitor's cookies. */
export function corsCredentials(ctx: ProjectContext, server: (f: SourceFile) => boolean, out: CheckOutput): void {
  const found: { file: SourceFile; hit: Hit }[] = [];
  for (const file of ctx.files) {
    if (!server(file)) continue;
    const code = ctx.codeOf(file);
    const hit = file.path.endsWith('.py') ? pyHit(code) : /\.[cm]?[jt]sx?$/.test(file.path) ? jsHit(code) : null;
    if (hit) found.push({ file, hit });
  }
  for (const { file, hit } of found.slice(0, MAX)) {
    const l = { file: file.path, line: ctx.lineOf(file, hit.index) };
    out.findings.push({
      id: 'cors-any-origin-credentials',
      severity: 'warning',
      title: `CORS allows any website together with cookies (${file.path})`,
      why:
        (hit.reflects
          ? 'This setup answers every website with "you are allowed, and you may send cookies". If your sign-in cookie is sent on cross-site requests, a page on another site can read your users\' data while they are signed in. '
          : 'Browsers refuse "*" together with credentials, so requests with cookies will fail. The usual quick fix is to echo back whatever origin asks, which lets any website read your users\' data while they are signed in. ') +
        'If this API uses no cookies, or is only reachable from a private network, you can ignore this.',
      location: l,
      fixPrompt:
        `In ${where(l)} my app's CORS settings allow any origin together with credentials. Please replace that with an explicit list of the origins that should be allowed (my production frontend, read from an environment variable, plus localhost in development), ` +
        'keep credentials on only if the frontend really sends cookies, and reject every other origin.',
    });
  }
  noteCut(
    out,
    'cors-any-origin-credentials',
    MAX,
    found.map((x) => x.file.path),
  );
}
