# How accurate is Launch Doctor?

Measured on 6 December 2026, on main after #63 to #67 (released as 0.4.7), with `node scripts/accuracy.mjs`.

**Short version:** on 12 public apps, 67 of the 74 findings I could judge were real problems (precision 91%), and 7 were false alarms. Every app that is deliberately insecure still has serious problems Launch Doctor doesn't look for: SQL injection, `eval` of user input, an open redirect and vulnerable dependencies. Those are listed at the end and are not in the numbers. A clean or good grade means the things it checks look fine, not that the app is secure.

## Method

- **Sample:** 12 of the 50 corpus apps (`scripts/corpus.json`), each at its pinned commit. They were picked to mix kinds of apps rather than at random:
  - Two deliberately insecure apps: OWASP Juice Shop and NodeGoat.
  - Two apps the December review looked at closely: bolt.diy and documenso.
  - Next.js + Supabase + Stripe starters: nextjs-subscription-payments, saas-starter, next-supabase-stripe-starter.
  - An AI app: roomGPT.
  - An Express starter: hackathon-starter.
  - Two Firebase apps: react-firebase-starter and codelab-friendlychat-web.
  - A FastAPI template: full-stack-fastapi-template.
- **Labels:** I read the code behind every critical and warning finding the tool raised on those apps, 79 in all, and labelled each one:
  - **real**: the problem is there, as described, at that severity.
  - **false alarm**: the problem isn't there, or the severity or wording overstates it. An example is a "critical" committed env file that only holds a test fixture.
  - **unsure**: it depends on how the app is deployed or what it is for. These 5 are left out of the numbers.

  The labels and a one-line reason for each are in [`scripts/ground-truth/`](../scripts/ground-truth/).
- **Misses:** each label file also lists real problems *inside what Launch Doctor claims to check* that it doesn't report, and real problems *outside* it. I looked for misses in the deliberately insecure apps by going through their known vulnerabilities, and spot-checked the AI endpoints and payment webhooks of the others. I did not audit every app line by line. So **recall here is measured against the problems I know about, and it is an upper bound**, not a measured fact about every problem in these apps.
- **Counting:** precision = real / (real + false alarms); recall = real / (real + misses). Checklist items ("check this yourself") are not findings and are not counted.
- **Who labelled:** an AI assistant (Claude) reading the code for the maintainer, the same assistant that wrote much of the tool. No second person has reviewed the labels yet, so they may share the tool's blind spots. Corrections are welcome as issues or pull requests to the label files.

To reproduce, run these from the repository root:

```bash
node scripts/corpus.mjs fetch    # clones the apps at their pinned commits (about 3 GB)
npm run build
node scripts/accuracy.mjs        # --json for machine-readable output, --check to fail when labels are out of date
```

`--check` fails when a finding has no label, or a labelled finding is no longer raised. A change to a rule that moves findings on these apps has to update the labels and this page in the same pull request.

## Results

| Category | Real | False alarms | Unsure | Missed (known) | Precision | Recall (known problems) |
|---|---:|---:|---:|---:|---:|---:|
| access | 1 | 1 | 1 | 1 | 50% | 50% |
| costs | 1 | 0 | 3 | 0 | 100% | 100% |
| database | 8 | 0 | 0 | 0 | 100% | 100% |
| first-impressions | 12 | 4 | 1 | 0 | 75% | 100% |
| legal | 18 | 0 | 0 | 0 | 100% | 100% |
| monitoring | 14 | 0 | 0 | 0 | 100% | 100% |
| payments | 1 | 0 | 0 | 0 | 100% | 100% |
| secrets | 12 | 2 | 0 | 0 | 86% | 100% |
| **Total** | **67** | **7** | **5** | **1** | **91%** | **99%** |

**How much to read into this:** the sample is small. Access, costs and payments have one to three judged findings each, so their percentages say very little. Most of the real findings are project-wide checklist warnings (no error tracking, no privacy policy, no preview image). Those are easy to get right, and they lift the total. Judged on the security categories alone (secrets, database, access, payments, costs), it is 23 real and 3 false alarms (88%), with 4 unsure.

### The 7 false alarms

| App | Rule | What went wrong |
|---|---|---|
| juice-shop | `jwt-not-verified` | `decode()` reads the app's own stored tokens to show the last login time. The result never decides access. |
| juice-shop | `hardcoded-localhost` | The cited `localhost` URL is a placeholder being *replaced* with the configured base URL. |
| documenso | `hardcoded-localhost` | A React default prop that every caller overrides. The other hits are env fallbacks and API examples. |
| nextjs-subscription-payments | `no-description` | The description is set through a variable (`description: description`). |
| hackathon-starter | `stripe-test-key` | Stripe's own published sample test key, in `.env.example`. |
| hackathon-starter | `env-committed` (critical) | A committed test fixture with dummy values. Critical overstates it. |
| hackathon-starter | `no-social-preview` | `og:image` is set in a Pug template, which the check doesn't read. |

### The 5 unsure

- **bolt.diy, `ai-endpoint-no-auth` (3):** the endpoints have no sign-in check. But bolt.diy is a self-hosted tool where callers send their own keys, so whether your money is spent depends on how it's deployed.
- **bolt.diy, `hardcoded-localhost`:** an example MCP config, and local-LLM defaults in a tool that usually runs locally.
- **full-stack-fastapi-template, `api-write-no-auth`:** the route really has no sign-in check, but it is only mounted when `FASTAPI_ENV == "development"`.

### Missed inside what it claims to check (1 known)

- **juice-shop, `missing-ownership-check`:** `routes/basket.ts:18-19` (`GET /rest/basket/:id`) loads any basket by id with no owner filter. The route is registered from `server.ts`, and the access checks don't follow handlers defined in another file, as the README says under "What it cannot do".

## Real problems outside what it checks

These are not counted above, because Launch Doctor doesn't claim to find them. They are why "Security basics" is called that.

| App | Kind | Where |
|---|---|---|
| juice-shop | SQL injection | `routes/login.ts:34`, `routes/search.ts:23` (string-built queries) |
| juice-shop | Code injection | `routes/captcha.ts:22` (`eval`) |
| juice-shop | Open redirect | `routes/redirect.ts:18` |
| juice-shop | Vulnerable dependencies | `package.json`: `express-jwt` 0.1.3, `jsonwebtoken` 0.4.0 |
| NodeGoat | Code injection | `app/routes/contributions.js:32-33` (`eval(req.body.preTax)`) |

For these, use a static analyser with dataflow (Semgrep, CodeQL) and a dependency scanner (`npm audit`, Dependabot, Socket, Snyk).

## What changed because of this

The December 2026 review found five cases where the tool was simply wrong. They were fixed in 0.4.7 before these numbers were taken:
- Juice Shop's one-line private key (`\r\n`) was missed.
- `auth.role() = 'authenticated'` policies were ignored.
- `for select using (true)` tables were counted as passed.
- The Deno webhook prompt used the synchronous `constructEvent`.
- Placeholder public variables in `.env.example` were called leaked.

The 7 false alarms above are the next ones to fix.
