# Launch Doctor roadmap

**Status: plan, written on 2 December 2026. Nothing on this page is built yet.**

This page lists what comes after the 0.5.0 engine rewrite. The rewrite itself (a parser, a project model and a rule engine, phases R0 to R8) is described in [architecture.md](architecture.md).

## Order

1. **0.4.0:** the security fixes from the stress test, and two access-control fixes. Merged; the maintainer publishes it.
2. **0.4.1:** grade history, the badge, scheduled monitoring, and the DNS rebinding fix for `scan <url>` (the scanner connects only to the address it checked; see [architecture.md, section 9](architecture.md#9-decisions)).
3. **0.5.0:** the engine rewrite, phases R1 to R8 ([architecture.md, section 6](architecture.md#6-migration-plan)).
4. **M1 to M8**, below. M1 starts only after 0.5.0 is merged and the maintainer says go.

## Rules for every milestone

- **Built on the 0.5.0 engine.** Each milestone uses the project model and the rule engine. Nothing structural is done with a regex-only shortcut.
- **One milestone per branch and pull request**, from the latest `main`. Each one stops with a summary (what changed, tests, the corpus diff, performance numbers) and waits for the maintainer's go-ahead.
- **The usual checks apply:**
  - the corpus gate (every difference labelled; "false alarm added" and "real problem missed" block the merge);
  - `npm test`, lint, `format:check` and typecheck before each commit;
  - README and CHANGELOG updates;
  - the Co-Authored-By line, and no force-push.
- **Local-first.** No account, no telemetry, and no AI model inside Launch Doctor. Anything that touches the network is opt-in behind a flag, documented in SECURITY.md and in the README's privacy section, and never sends source code anywhere.
- **Secrets stay secret.** Full secrets and provider tokens are never printed, stored or logged.
- **Dependencies need approval.** Every new dependency is approved by the maintainer first. Big optional parts (a browser engine, for example) go in a separate package, never in `launch-doctor` itself.

## M1: Coverage and an honest grade

A grade is only as good as what was checked. M1 makes the report say how much that was.

- **Coverage is tracked:**
  - files parsed, against files skipped or unparseable;
  - frameworks recognised, against not recognised;
  - endpoints fully analysed, against unknown;
  - categories skipped;
  - the file and byte limits hit.
- **An area breakdown** in the report and `--json`: Security, Reliability, Payments, Legal & trust, First impressions and Production config. Production config shows "not verified" unless the M6 checks ran. This is a view over existing results: the grading formula stays the same unless the maintainer approves a change.
- **An honest verdict.** When coverage is low, the verdict says the check was incomplete, and never "Looks ready to launch". The threshold is proposed from the corpus.
- **Confidence on each finding:** "confirmed" (high confidence) or "needs review" (medium or low), using the confidence levels from R3.
- **Corpus:** coverage is reported per app, with a list of the apps under the threshold and why.

Builds on: the project model's unknown and unresolved counts (R2), the confidence levels (R3), the reader limits (0.4.0 and R6).

## M2: Rules for the bugs AI tools make

Rules on the new engine, one commit per rule group, each with fixtures that must be found, fixtures that must not be, and the corpus gate.

- **Rules on the project model:**
  - Server Actions without a sign-in check;
  - protection only in the browser (admin and paid features with no server-side check);
  - environment variables that are read but missing from `.env.example`, and Stripe test keys in production config;
  - build safety switches turned off (`ignoreBuildErrors`, `ignoreDuringBuilds`);
  - user input in the system prompt of an AI call that has tools able to write;
  - AI output rendered as raw HTML;
  - AI calls with no `max_tokens`;
  - secrets in `.cursorrules`, `CLAUDE.md`, `AGENTS.md` and MCP config files.
- **Rules that use input tracking (R5):**
  - raw SQL built from request data;
  - `dangerouslySetInnerHTML`, `v-html`, `{@html}` and `innerHTML` fed with request or database data;
  - `eval` or `new Function` on input;
  - SSRF: `fetch` to a URL the user supplied;
  - open redirects;
  - CORS `*` with credentials;
  - stack traces or raw database errors sent to users;
  - Supabase `security definer` functions callable by `anon` or `public`;
  - open Firebase Storage rules;
  - uploads with no size or type limit.

Builds on: the rule engine (R3), the migrated categories (R4), input tracking (R5).

## M3: Supply chain (opt-in: `--online`, or an offline cache)

- **Ecosystems covered:** npm, pnpm and yarn lockfiles (`package-lock.json`, `pnpm-lock.yaml`, `yarn.lock`), and Python's `requirements` files, `poetry.lock` and `uv.lock`.
- **Known vulnerabilities from OSV.dev**, split into direct and transitive dependencies, with the fixed version and the files that import each direct dependency.
- **Made-up package names:** packages that don't exist on npm or PyPI, or that are very new with very few downloads.
- **Install scripts:** new or changed dependencies with `preinstall`, `install` or `postinstall` scripts.
- **Lockfiles and version ranges:** the lockfile is missing or out of sync with `package.json`; version ranges like `*`, `latest` or a git URL.
- **Optional offline mode:** the vulnerability check can use a cached copy of the OSV data instead of the network. The cache is downloaded only by an explicit command, `launch-doctor update-vulns`, never during a scan, and the report shows how old the cached data is.
- **Without `--online` or the offline cache:** one line in the report says these checks were skipped, so coverage (M1) stays honest.

Network access: only with `--online` or `launch-doctor update-vulns`, and the exact requests are listed in SECURITY.md. `update-vulns` downloads OSV's full public vulnerability data for npm and PyPI and sends nothing about the project (no package names, versions or code). `--online` sends package names and versions during a scan.

## M4: A checklist you can complete

- **`launch-doctor checklist`** goes through the "check yourself" items interactively. Each item has the instruction and a link to the right page of the provider's dashboard, and can be marked done with an optional note.
- **Saved in `.launchdoctor/checklist.json`**, which is committed so the team shares it. Each entry has the item id, whether it is done, when, by whom (the git user name) and the note.
- **Items go stale** after a set time (90 days by default), or when the related code changes. For example, a new migration makes "backups tested" or "RLS reviewed" stale. Stale items show as not done.
- **In the report:** the report and `--json` show the checklist status. Done items never change the grading formula.

Builds on: the config file and its schema (R7), the project model (to know which code an item depends on).

## M5: Close the loop with the user's own AI tool

- **`launch-doctor fix <ref> --agent claude|cursor|codex`:**
  - passes the finding's fix prompt, with the code snippet, to that agent's own command-line tool;
  - runs only if the tool is installed and signed in under the user's own account;
  - afterwards runs `verify`, and shows `git diff --stat` and the verify result;
  - never commits.
- **A clean working tree is required** unless `--allow-dirty` is given, so the diff shows only the agent's changes.
- **Sensitive findings** (auth, payments, database policies and secrets) always show the diff and ask for confirmation before reporting success, whatever other flags are set. If verify fails, the output says so plainly.
- **`launch-doctor report-false-alarm <ref>`** builds a GitHub issue body with the finding id, the version, the smallest code snippet (secrets masked) and a reason field, and prints a prefilled issue URL. Nothing is sent automatically: the user reviews it and submits it.

Builds on: `verify`, finding refs and snippets in fix prompts (R8).

## M6: Production settings (opt-in, read-only; Supabase and Vercel first)

- **Tokens** come only from environment variables, never from config files. The exact API calls and the minimum token scopes are documented.
- **Supabase (Management API):**
  - the live RLS state and policies per table, compared with the migrations (drift is reported);
  - public storage buckets;
  - the backup and point-in-time recovery status;
  - custom SMTP for auth emails.
- **Vercel:**
  - environment variable names per environment (production, preview and development);
  - production variables that the code reads but that are missing;
  - Stripe test keys in production.

  If a prefix check needs a value, the value is read, only its prefix is checked, and it is discarded: never printed or stored. Metadata is used instead wherever the API allows.
- **Effect on the report:** these results fill the "Production config" area from M1, and replace the matching manual checklist items when they ran.
- **Other providers:** Stripe and others come later, only if the maintainer asks.

## M7: Runtime security checks (a separate, optional package)

- **A separate package** (for example `@launch-doctor/runtime`), with Playwright as its own dependency. The main package only detects that it is installed.
- **The command:** `launch-doctor test <url>`.
- **Where it runs:** only against a local or preview URL, with test accounts the user provides through environment variables. Never against production accounts, and it never clicks anything destructive (delete, pay, send).
- **Checks:**
  - protected pages redirect or refuse when signed out;
  - logging out really ends the session (the old session cookie is rejected afterwards);
  - two accounts: user A can't load user B's records through pages or API routes;
  - the sign-up and sign-in pages load without errors.
- **An optional flows file** (`launchdoctor.flows.json`) lists URLs and which ones need sign-in. Without it, the endpoints come from the project model.

## M8: Custom rules (declarative only)

- **Custom rules in JSON or YAML** in the config file. They match on project-model facts (for example "endpoints under `/api/admin` must have a guard", forbidden imports in browser code, required environment variables) or on file patterns. Each has an id, severity, title, why and fix prompt.
- **Validation:** custom rules are checked against the published config schema, and errors are reported clearly.
- **No JavaScript plugins.** This is a decision, not a gap: a security scanner must not run third-party code. A plugin would run with the user's rights on every scan (in hooks, in CI with repository tokens), which is exactly the kind of supply-chain risk Launch Doctor warns about. Declarative rules give the same reach over the project model without executing anything.

Builds on: the config file and schema (R7), the project model (R2).

## Not on the roadmap

- **A built-in AI model.** Launch Doctor stays deterministic and offline: the same code gives the same findings, nothing is sent to a model provider, and there is no per-scan cost. When a fix needs an AI, M5 hands the prompt to the AI tool the user already has.
- **JavaScript plugins.** A scanner must not run third-party code (see M8). Custom rules are declarative.
- **A cloud dashboard or accounts.** Local-first is the point: the code never leaves the machine, and there is no account to create or breach. Teams share results through the GitHub Action, pull request comments, the job summary, SARIF and the committed checklist (M4).
- **A bundled Lighthouse.** It would bring a whole browser into the package for checks (performance and accessibility scores) that are not launch safety, and good tools for them already exist. At most, a later version could run Lighthouse if the user already has it installed.
- **SBOM and license checks.** They answer compliance questions, not the launch mistakes Launch Doctor looks for, and mature tools already do them well. M3 covers the supply-chain risks that hit small apps most (known vulnerabilities, made-up packages, install scripts, unpinned versions).
