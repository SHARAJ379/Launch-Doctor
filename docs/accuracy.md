# How accurate is Launch Doctor?

Measured on 6 December 2026 with `node scripts/accuracy.mjs`, first on 0.4.7 and again for 0.4.8 after the fixes it led to.

**Short version:**
- **0.4.7:** on 12 public apps, 67 of the 74 findings I could judge were real problems (91%), and 7 were false alarms.
- **0.4.8:** after fixing those 7, the same apps give 67 real, 0 false alarms and 6 unsure.
- **Read that 0 with care.** The fixes were made by looking at exactly these apps, so the 0.4.8 number shows the fixes work on the cases they were written for. It does not measure how often the tool is wrong on apps it hasn't seen. The 0.4.7 figure (91%) is the better estimate of that until a fresh sample is labelled (see "Next" below).
- **Out of scope:** every deliberately insecure app still has serious problems Launch Doctor doesn't look for (SQL injection, `eval` of user input, an open redirect, vulnerable dependencies). They are listed at the end and are not in the numbers. A good grade means the things it checks look fine, not that the app is secure.

## Method

- **Sample:** 12 of the 50 corpus apps (`scripts/corpus.json`), each at its pinned commit. They were picked to mix kinds of apps rather than at random:
  - Two deliberately insecure apps: OWASP Juice Shop and NodeGoat.
  - Two apps the December review looked at closely: bolt.diy and documenso.
  - Next.js + Supabase + Stripe starters: nextjs-subscription-payments, saas-starter, next-supabase-stripe-starter.
  - An AI app: roomGPT.
  - An Express starter: hackathon-starter.
  - Two Firebase apps: react-firebase-starter and codelab-friendlychat-web.
  - A FastAPI template: full-stack-fastapi-template.
- **Labels:** I read the code behind every critical and warning finding the tool raised on those apps, and labelled each one:
  - **real**: the problem is there, as described, at that severity.
  - **false alarm**: the problem isn't there, or the severity or wording overstates it.
  - **unsure**: it depends on how the app is deployed or what it is for. These are left out of the numbers.

  The labels and a one-line reason for each are in [`scripts/ground-truth/`](../scripts/ground-truth/).
- **Misses:** each label file also lists real problems *inside what Launch Doctor claims to check* that it doesn't report, and real problems *outside* it. I looked for misses in the deliberately insecure apps by going through their known vulnerabilities, and spot-checked the AI endpoints and payment webhooks of the others. I did not audit every app line by line. So **recall here is measured against the problems I know about, and it is an upper bound**, not a measured fact about every problem in these apps.
- **Counting:** precision = real / (real + false alarms); recall = real / (real + misses). Checklist items ("check this yourself") are not findings and are not counted.
- **Who labelled:** an AI assistant (Claude) reading the code for the maintainer, the same assistant that wrote much of the tool. No second person has reviewed the labels yet, so they may share the tool's blind spots. Two of my own 0.4.7 labels turned out wrong when the code was read again for 0.4.8 (see below). Corrections are welcome as issues or pull requests to the label files.

To reproduce, run these from the repository root:

```bash
node scripts/corpus.mjs fetch    # clones the apps at their pinned commits (about 3 GB)
npm run build
node scripts/accuracy.mjs        # --json for machine-readable output, --check to fail when labels are out of date
```

`--check` fails when a finding has no label, or a labelled finding is no longer raised. A change to a rule that moves findings on these apps has to update the labels and this page in the same pull request.

## Results

| Category | 0.4.7: real / false / unsure | 0.4.8: real / false / unsure | Missed (known) | 0.4.7 precision | 0.4.8 precision | Recall (known problems) |
|---|---:|---:|---:|---:|---:|---:|
| access | 1 / 1 / 1 | 1 / 0 / 1 | 1 | 50% | 100% | 50% |
| costs | 1 / 0 / 3 | 1 / 0 / 3 | 0 | 100% | 100% | 100% |
| database | 8 / 0 / 0 | 8 / 0 / 0 | 0 | 100% | 100% | 100% |
| first-impressions | 12 / 4 / 1 | 12 / 0 / 1 | 0 | 75% | 100% | 100% |
| legal | 18 / 0 / 0 | 18 / 0 / 0 | 0 | 100% | 100% | 100% |
| monitoring | 14 / 0 / 0 | 14 / 0 / 0 | 0 | 100% | 100% | 100% |
| payments | 1 / 0 / 0 | 1 / 0 / 0 | 0 | 100% | 100% | 100% |
| secrets | 12 / 2 / 0 | 12 / 0 / 1 | 0 | 86% | 100% | 100% |
| **Total** | **67 / 7 / 5** | **67 / 0 / 6** | **1** | **91%** | **100%** | **99%** |

**How much to read into this:**
- **The sample is small.** Access, costs and payments have one to three judged findings each, so their percentages say very little.
- **Easy findings lift the total.** Most of the real findings are project-wide checklist warnings (no error tracking, no privacy policy, no preview image), which are easy to get right.
- **Security categories alone** (secrets, database, access, payments, costs):
  - 0.4.7: 23 real and 3 false alarms (88%), with 4 unsure;
  - 0.4.8: 23 real and 0 false alarms, with 5 unsure.
- **The 0.4.8 column is not an independent measurement** (see the short version).

### The 7 false alarms of 0.4.7, and what 0.4.8 changed

| App | Rule | What went wrong | Fixed in 0.4.8 by |
|---|---|---|---|
| juice-shop | `jwt-not-verified` | `decode()` reads the app's own stored tokens to show the last login time; the result never decides access. | Skipping a decode whose variable is assigned in the same file from something that isn't the request. A token from a parameter or the request is still flagged. |
| juice-shop | `hardcoded-localhost` | The cited `localhost` URL is a placeholder being *replaced* with the configured base URL. | Skipping a URL that is an argument to `replace…`, `includes`, `startsWith`, `endsWith`, `indexOf` or `match`, or compared with `===`. |
| documenso | `hardcoded-localhost` | A React default prop that every caller overrides. | Skipping a default value on its own line ending in a comma (`assetBaseUrl = 'http://localhost:3002',`). A JSX attribute or an assignment is still flagged. |
| nextjs-subscription-payments | `no-description` | The description is set through a variable (`description: description`). | Accepting a variable and the shorthand (`{ title, description }`). |
| hackathon-starter | `stripe-test-key` | Stripe's own published sample test key, in `.env.example`. | Recognising Stripe's two published sample keys (stored as SHA-256 hashes) as not secret. |
| hackathon-starter | `env-committed` (critical) | Labelled as a test fixture whose critical came from the Stripe sample key. | Not fixed: the label was wrong. The critical comes from `LASTFM_KEY`, a 32-character value that may be a real key. It is relabelled **unsure**, and the rule is unchanged. |
| hackathon-starter | `no-social-preview` | `og:image` is set in a Pug template, which wasn't read. | Reading server templates (Pug, EJS, Handlebars, Nunjucks, Liquid, Twig, ERB, Jinja) and looking for `og:image` in them. |

Each fix has a test that fails on 0.4.7 and keeps the real case a finding (`test/accuracy-false-alarms.test.ts`).

### Other changes on these apps in 0.4.8

- **roomGPT, `no-description`:** labelled *real* in 0.4.7, but `app/layout.tsx` sets `description` through the shorthand. That label was wrong. The finding no longer appears, so it leaves the counts: one real finding fewer.
- **juice-shop, `hardcoded-localhost`:** now points at `lib/startup/registerWebsocketEvents.ts:19`, where the production socket.io server only allows the origin `http://localhost:4200`. It was one of the "3 places" hidden behind the false first location. Labelled **real**: one real finding more.
- **Real findings kept:** two other corpus apps (ai-template and flask-stripe-checkout) briefly lost real `hardcoded-localhost` findings (a JSX `href` and a Python assignment) during the fix. The final rule keeps both, and a test covers each.

### The 6 unsure

- **bolt.diy, `ai-endpoint-no-auth` (3):** the endpoints have no sign-in check. But bolt.diy is a self-hosted tool where callers send their own keys, so whether your money is spent depends on how it's deployed.
- **bolt.diy, `hardcoded-localhost`:** an example MCP config, and local-LLM defaults in a tool that usually runs locally.
- **full-stack-fastapi-template, `api-write-no-auth`:** the route really has no sign-in check, but it is only mounted when `FASTAPI_ENV == "development"`.
- **hackathon-starter, `env-committed` (critical) on `test/.env.test`:** see the table above.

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

## History

- **0.4.7:** the December 2026 review found five cases where the tool was simply wrong, fixed before the first numbers were taken:
  - Juice Shop's one-line private key (`\r\n`) was missed;
  - `auth.role() = 'authenticated'` policies were ignored;
  - `for select using (true)` tables were counted as passed;
  - the Deno webhook prompt used the synchronous `constructEvent`;
  - placeholder public variables in `.env.example` were called leaked.
- **0.4.8:** six of the 7 measured false alarms were fixed, and one was a wrong label.

## Next

A measurement that isn't tuned to its own sample needs apps that weren't used to write the fixes. The next step is to label 12 *other* corpus apps the same way, before looking at their findings, and report those numbers next to these.
