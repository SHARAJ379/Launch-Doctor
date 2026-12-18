import type { ProjectContext, SourceFile } from '../project.js';
import type { CheckOutput } from '../types.js';
import { where } from './common.js';
import { hasCustomLimiter, RATE_LIMIT_PACKAGES, RATE_LIMIT_USAGE } from './costs.js';

/** The app compares a password itself, so no sign-in provider is limiting the guesses for it. */
const PASSWORD_CHECK =
  /\b(?:bcrypt|bcryptjs|argon2)\s*\.\s*(?:compare|compareSync|verify|checkpw)\s*\(|(?<!\bdef\s)(?<!\bfunction\s)\b(?:check_password_hash|verify_password|check_password)\s*\(|\bpwd_context\s*\.\s*verify\s*\(/;

/** The file is about signing in, not about changing a password you already proved. */
const LOGIN_PATH = /log[_-]?in|sign[_-]?in|auth|session|token|passport/i;
const LOGIN_CODE =
  /["'`][\w/:-]*\/(?:log[_-]?in|sign[_-]?in|token)\/?["'`]|\b(?:def|function)\s+(?:log_?in|sign_?in)\w*\s*\(|\bauthorize\s*\(\s*credentials\b|\bnew\s+LocalStrategy\s*\(/i;

/** Python limiters, and settings that only exist when a limiter is in use. */
const PY_LIMITER =
  /^[ \t]*(?:from|import)[ \t]+(?:slowapi|flask_limiter|django_ratelimit|ratelimit|axes|fastapi_limiter)\b|\bthrottle_classes\b|\bDEFAULT_THROTTLE_CLASSES\b|["']axes["']/m;

/** A password sign-in of the app's own, with no rate limit anywhere we can see. */
export function loginRateLimit(ctx: ProjectContext, server: (f: SourceFile) => boolean, out: CheckOutput): void {
  const login = ctx
    .findCode(PASSWORD_CHECK, server)
    .find((m) => LOGIN_PATH.test(m.file.path) || LOGIN_CODE.test(ctx.codeOf(m.file)));
  if (!login) return;
  const limited =
    RATE_LIMIT_PACKAGES.some((p) => ctx.imported(p)) ||
    ctx.findCode(RATE_LIMIT_USAGE, server, 1).length > 0 ||
    ctx.files.some((f) => server(f) && (hasCustomLimiter(ctx.codeOf(f)) || PY_LIMITER.test(ctx.codeOf(f))));
  if (limited) {
    out.passed.push('A rate limit is in place for an app with its own password sign-in');
    return;
  }
  const l = { file: login.file.path, line: login.line };
  out.findings.push({
    id: 'no-login-rate-limit',
    severity: 'warning',
    title: `No rate limit on password sign-in (${login.file.path})`,
    why: 'Your app checks passwords itself, and nothing we could see limits how often someone can try. A script can guess thousands of passwords, or replay leaked ones. If a gateway, CDN or your host already limits sign-in attempts, you can ignore this.',
    location: l,
    fixPrompt:
      `In ${where(l)} my app checks a password, and Launch Doctor found no rate limiting. First check whether sign-in attempts are already limited somewhere it couldn't see (a gateway, a CDN or my host's settings). ` +
      'If not, limit attempts per account and per IP address (for example 5 per minute), answer HTTP 429 when the limit is hit, use the same error message for a wrong email and a wrong password, and use a rate-limiting library that fits my framework.',
  });
}
