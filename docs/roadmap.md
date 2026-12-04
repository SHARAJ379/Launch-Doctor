# Launch Doctor roadmap

**Status: plan, written on 2 December 2026 and revised on 4 December 2026. Nothing on this page is built yet, except where a section says a check already exists.**

This page lists what comes after the 0.5.0 engine rewrite. The rewrite itself (a parser, a project model and a rule engine, phases R0 to R8) is described in [architecture.md](architecture.md). What Launch Doctor checks today, mapped to the OWASP Top 10, and what it does not check, is in [coverage.md](coverage.md).

## Order

1. **0.4.0:** the security fixes from the stress test, and two access-control fixes. Merged; the maintainer publishes it.
2. **0.4.1:** grade history, the badge, scheduled monitoring, and the DNS rebinding fix for `scan <url>` (the scanner connects only to the address it checked; see [architecture.md, section 9](architecture.md#9-decisions)).
3. **0.5.0:** the engine rewrite, phases R1 to R8 ([architecture.md, section 6](architecture.md#6-migration-plan)).
4. **M1 to M13**, below. M1 starts only after 0.5.0 is merged and the maintainer says go.

| Milestone | What it adds |
| --------- | ------------ |
| M1 | Coverage, and two headline grades (Security and Launch readiness) |
| M2 | Rules for the bugs AI tools make, including AI agent and MCP configs |
| M3 | Deployment config: Dockerfile, GitHub Actions, host config files, debug mode |
| M4 | More frameworks |
| M5 | Reliability, including more live-scan checks |
| M6 | Polish: accessibility basics and a shareable HTML report |
| M7 | Strictness presets |
| M8 | Supply chain (opt-in network access) |
| M9 | A checklist you can complete |
| M10 | `explain`, `compare` and closing the loop with the user's own AI tool |
| M11 | Production settings (opt-in, read-only) |
| M12 | Runtime security checks (a separate package) |
| M13 | Custom rules (declarative only) |

The order after M2 is a proposal, not a promise. M3 to M7 are independent of each other and can be reordered on the maintainer's word. M8 to M13 keep their relative order because later ones build on earlier ones.

## Rules for every milestone

- **Built on the 0.5.0 engine.** Each milestone uses the project model and the rule engine. Nothing structural is done with a regex-only shortcut.
- **One milestone per branch and pull request**, from the latest `main`. Each one stops with a summary (what changed, tests, the corpus diff, performance numbers) and waits for the maintainer's go-ahead.
- **The usual checks apply:**
  - the corpus gate (every difference labelled; "false alarm added" and "real problem missed" block the merge);
  - `npm test`, lint, `format:check` and typecheck before each commit;
  - README and CHANGELOG updates;
  - the Co-Authored-By line, and no force-push.
- **Every new rule has a "how to verify" field** in its metadata (see M10): one or two sentences saying how to check the problem is really gone.
- **Local-first.** No account, no telemetry, and no AI model inside Launch Doctor. Anything that touches the network is opt-in behind a flag, documented in SECURITY.md and in the README's privacy section, and never sends source code anywhere.
- **Secrets stay secret.** Full secrets and provider tokens are never printed, stored or logged.
- **Dependencies need approval.** Every new dependency is approved by the maintainer first. Big optional parts (a browser engine, for example) go in a separate package, never in `launch-doctor` itself. Where a milestone needs a parser for a new file format (YAML, TOML), that is a dependency question for the maintainer, not a decision made inside the milestone.
- **Coverage claims stay honest.** No milestone, README line or report text says Launch Doctor covers a whole standard or a whole class of bugs. [coverage.md](coverage.md) is updated in the same pull request as any new check.

## M1: Coverage and two honest grades

A grade is only as good as what was checked. M1 makes the report say how much that was, and splits the single grade into two, because "is this safe?" and "is this ready?" are different questions with different consequences.

- **Coverage is tracked:**
  - files parsed, against files skipped or unparseable;
  - frameworks recognised, against not recognised;
  - endpoints fully analysed, against unknown;
  - categories skipped;
  - the file and byte limits hit.
- **Two headline grades,** each with its own letter and its own area breakdown:
  - **Security:** secrets, database, access control, payments, AI costs and dependencies.
  - **Launch readiness:** email, monitoring, legal, first impressions and reliability.
  - Areas whose checks do not exist yet show "not checked", never a clean result. Dependencies arrive with M8 and reliability with M5, so until then those two areas say so.
- **The rule between them:**
  - **Any critical security finding makes Security an F.**
  - **Launch-readiness gaps never produce an F.** A missing privacy policy or error tracking is a real gap, but it is not a reason to call a project unsafe. The Launch readiness grade has a floor of D, whatever severity an individual finding carries in the list.
  - The existing per-area scoring (the critical and warning costs in `grade.ts`) stays as it is. What changes is how areas are grouped and which headline grade they feed.
- **The old overall grade stays in `--json`** (same fields, same formula as before) so existing scripts, CI gates, the badge and the grade history keep working. The terminal report leads with the two new grades. Recorded history keeps the old overall grade, so a run before and after M1 stay comparable.
- **Three finding states** replace the single "confidence" label, mapped from the R3 confidence levels:
  - **Confirmed:** high confidence. Launch Doctor saw the problem itself (a committed live key, a webhook handler with no signature check).
  - **Likely:** medium confidence. The pattern is almost always a bug, but something outside the analysed code could make it safe.
  - **Needs manual review:** low confidence, or a check Launch Doctor can only point at (a setting in a dashboard, a policy it could not fully read).
  - The thresholds are proposed from the corpus, not guessed: the corpus run for M1 shows how many findings land in each state.
- **Weighting by app type.** Not every project needs the same things. The project model detects one of four types, and the type changes how areas are weighted inside each headline grade (never the critical-means-F rule):
  - **portfolio** (no accounts, no payments, no stored user data);
  - **SaaS with accounts** (sign-in, user-owned records);
  - **payments** (a payment provider SDK or webhook handler);
  - **personal data** (forms, profiles or uploads that collect personal information).
  - Detection uses facts from the project model (auth libraries, payment SDKs, database tables with user columns, form fields). The report says which type was detected and why. A **preset** in the config file overrides the detection, and a project can match more than one type, in which case the strictest weighting applies. The named strictness presets are in M7.
- **An honest verdict.** When coverage is low, the verdict says the check was incomplete, and never "Looks ready to launch". The threshold is proposed from the corpus.
- **Production config** is shown as "not verified" unless the M11 checks ran.
- **Corpus:** coverage is reported per app, with a list of the apps under the threshold and why, and the app type detected for each.

Builds on: the project model's unknown and unresolved counts (R2), the confidence levels (R3), the reader limits (0.4.0 and R6), the config file (R7).

## M2: Rules for the bugs AI tools make

Rules on the new engine, one commit per rule group, each with fixtures that must be found, fixtures that must not be, and the corpus gate.

- **Rules on the project model:**
  - Server Actions without a sign-in check;
  - protection only in the browser (admin and paid features with no server-side check);
  - environment variables that are read but missing from `.env.example`, and Stripe test keys in production config;
  - build safety switches turned off (`ignoreBuildErrors`, `ignoreDuringBuilds`);
  - user input in the system prompt of an AI call that has tools able to write;
  - AI output rendered as raw HTML;
  - AI calls with no `max_tokens`.
- **AI agent and MCP configs.** The files that tell an AI coding tool what it may do are now part of the project's attack surface, and they are often committed by accident. Checked in the instruction files (`.cursorrules`, `CLAUDE.md`, `AGENTS.md`) and in the agent and MCP config files of the common tools (the exact file list is decided and tested in the milestone):
  - MCP servers given **full disk access** (a filesystem server rooted at `/`, the home folder or a drive, instead of the project folder) or **shell access** (a server that runs arbitrary commands);
  - **tokens in the config** (provider keys, database URLs with passwords, personal access tokens), reported masked like every other secret;
  - **auto-approve settings** (tool calls or commands approved without asking, permission rules that allow any shell command).
  - These are reported as Likely or Needs manual review unless a secret is actually present: whether broad access is acceptable depends on how the developer uses the tool, and the report says so.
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

## M3: Deployment config

The files that decide how the app is built and run are code too, and AI tools generate them with the same habits. Static checks on files in the repository; nothing is built, run or fetched.

- **Dockerfile:**
  - the container runs as root (no `USER` line before the final command);
  - secrets in `ENV` or `ARG` (they end up in the image layers and in `docker history`);
  - `.env` files copied into the image (`COPY . .` with no `.dockerignore` entry for them, or an explicit `COPY .env`).
- **GitHub Actions workflows:**
  - `pull_request_target` combined with checking out the pull request's code (it runs untrusted code with the repository's secrets);
  - secrets echoed or printed to the log;
  - third-party actions not pinned to a full commit SHA (a tag can be moved).
- **Host config files** (`vercel.json`, `netlify.toml`): no security headers set (for example `Content-Security-Policy`, `X-Content-Type-Options`, `Referrer-Policy`, clickjacking protection). A project that sets headers in its own code (middleware, `next.config`) is recognised and not reported.
- **Debug mode left on:** `DEBUG=true`, Django `DEBUG = True` outside a development settings file, Flask `debug=True` or `app.run(debug=True)`, and the same flags in committed production config.
- **Limits, stated up front:** these checks read what is committed. They cannot see a header set in a hosting dashboard, or a variable set only on the server. Findings about missing headers are Likely at best, and the live scan (`scan <url>`) is the way to confirm what is really served.

Builds on: the project model (R2) and the rule engine (R3). Reading `.toml` and `.yml` needs a parser; whether that is a new dependency is the maintainer's call before the milestone starts.

## M4: More frameworks

Each framework gets what the existing ones have: routes and endpoints read into the project model, its own way of guarding a route recognised, fixtures that must and must not be flagged, and apps from that framework in the corpus.

- **SvelteKit:** `+server` endpoints, form actions, `hooks.server`.
- **Remix and React Router** (framework mode): loaders and actions.
- **NestJS:** controllers, guards and decorators.
- **FastAPI, deeper:** dependency-injected auth (`Depends`), routers and sub-applications, background tasks.
- **Django, deeper:** class-based views and mixins, DRF permission classes, `urls.py` includes, `settings.py` security options.

A framework is added to "recognised" in the coverage report (M1) only when its corpus apps pass the gate. Until then the report says the framework was not analysed in depth, rather than staying silent.

Builds on: the framework adapters of the project model (R2).

## M5: Reliability

The checks for things that work in a demo and fail at the first real traffic. They feed the Reliability area of Launch readiness (M1).

- **Rules on the project model:**
  - list endpoints with no limit or pagination (one request can return the whole table);
  - foreign keys without an index (slow joins and slow deletes as tables grow);
  - webhooks processed twice (a handler with no event-id check, so a retry from the provider repeats the work).
- **Live scan additions** (`scan <url>`):
  - **TLS certificate expiring within 30 days** (new). The certificate is read from the connection the scanner already makes, which stays pinned to the address that was checked ([architecture.md, section 9](architecture.md#9-decisions)).
  - **page weight:** the size of the first page and what it loads directly.
  - **caching headers:** static assets served with no or very short caching.
  - **broken internal links,** found by following the links on the pages the scan already fetches, within the existing request and size limits.
  - **viewport:** a missing `viewport` meta tag.
- **Already in the live scan, unchanged by this milestone:** no HTTP-to-HTTPS redirect (`live-http-no-redirect`) and a missing `Strict-Transport-Security` header (`live-missing-hsts`). They are listed here so the live checks are described in one place. M1 decides which headline grade each counts under.

Builds on: the project model (R2), the live scanner (0.4.1).

## M6: Polish

Small things that make a finished site look finished, and a report that can be shared.

- **Accessibility basics:** images with no `alt` text, and a missing `lang` attribute on the page. These two checks are not an accessibility audit and the report never calls them one.
- **A shareable, self-contained HTML report:** one file with the styles and data inline, no scripts that load from elsewhere and no network requests when opened. It follows the same masking rules as every other output (no full secrets, no file contents beyond the short snippets already shown). Meant for sending to a client, a co-founder or a reviewer who does not run the CLI.

## M7: Strictness presets

Named presets in the config file (R7) for the projects where the default level is too loose. A preset changes weighting and which findings fail a CI run. It never hides a critical finding or turns a critical into something less.

- **`weekend`:** for a quick project that does not hold anyone's money or data. Looser weighting of Launch readiness gaps.
- **`payments`:** for anything that takes money. Payment and webhook findings count more, and warnings in the payments area fail CI.
- **`personal-data`:** for anything that stores personal information. Access control, database policy, legal and account-deletion findings count more.

The M1 app-type detection suggests a preset ("this looks like a payments project; consider `payments`") but never applies a stricter one silently. An explicit preset always wins over detection.

Builds on: the config file and schema (R7), app types and weighting (M1).

## M8: Supply chain (opt-in: `--online`, or an offline cache)

- **Ecosystems covered:** npm, pnpm and yarn lockfiles (`package-lock.json`, `pnpm-lock.yaml`, `yarn.lock`), and Python's `requirements` files, `poetry.lock` and `uv.lock`.
- **Known vulnerabilities from OSV.dev**, split into direct and transitive dependencies, with the fixed version and the files that import each direct dependency.
- **Made-up package names:** packages that don't exist on npm or PyPI, or that are very new with very few downloads.
- **Install scripts:** new or changed dependencies with `preinstall`, `install` or `postinstall` scripts.
- **Lockfiles and version ranges:** the lockfile is missing or out of sync with `package.json`; version ranges like `*`, `latest` or a git URL.
- **Optional offline mode:** the vulnerability check can use a cached copy of the OSV data instead of the network. The cache is downloaded only by an explicit command, `launch-doctor update-vulns`, never during a scan, and the report shows how old the cached data is.
- **Without `--online` or the offline cache:** one line in the report says these checks were skipped, so coverage (M1) stays honest, and the Dependencies area of the Security grade shows "not checked".

Network access: only with `--online` or `launch-doctor update-vulns`, and the exact requests are listed in SECURITY.md. `update-vulns` downloads OSV's full public vulnerability data for npm and PyPI and sends nothing about the project (no package names, versions or code). `--online` sends package names and versions during a scan.

## M9: A checklist you can complete

- **`launch-doctor checklist`** goes through the "check yourself" items interactively. Each item has the instruction and a link to the right page of the provider's dashboard, and can be marked done with an optional note.
- **Saved in `.launchdoctor/checklist.json`**, which is committed so the team shares it. Each entry has the item id, whether it is done, when, by whom (the git user name) and the note.
- **Items go stale** after a set time (90 days by default), or when the related code changes. For example, a new migration makes "backups tested" or "RLS reviewed" stale. Stale items show as not done.
- **In the report:** the report and `--json` show the checklist status. Done items never change the grading formula.

Builds on: the config file and its schema (R7), the project model (to know which code an item depends on).

## M10: Explain, compare, and close the loop with the user's own AI tool

- **`launch-doctor explain <ref>`:** a plain-language page about one finding, built only from the rule's own metadata and the finding's location (no network, no model). It answers five questions:
  1. what happened;
  2. why it matters;
  3. how it could be abused;
  4. how to fix it;
  5. how to check it is fixed.
- **A "how to verify" field in every rule's metadata,** required by the rule schema from M1 on, so a rule without one fails the build. It says how to confirm the fix: a command to run, a request to send, a setting to look at, or "run `launch-doctor verify <ref>`" where Launch Doctor can check it itself. `explain` shows it, and so do the fix prompts. Custom rules (M13) must have it too.
- **`launch-doctor compare`:** what changed since the last recorded run. It lists **fixed** findings (in the last run, gone now) and **new** findings (not in the last run), matched by fingerprint, next to the grade change. It reads the grade history written by `--record` (0.4.1), which holds only counts and a commit, so the last run's fingerprints are needed too: this milestone adds them to the recorded entries, as fingerprints only (no finding text, file names or snippets). Entries recorded before that have no fingerprints, and `compare` says so instead of guessing. It is local and read-only.
- **`launch-doctor fix <ref> --agent claude|cursor|codex`:**
  - passes the finding's fix prompt, with the code snippet, to that agent's own command-line tool;
  - runs only if the tool is installed and signed in under the user's own account;
  - afterwards runs `verify`, and shows `git diff --stat` and the verify result;
  - never commits.
- **A clean working tree is required** unless `--allow-dirty` is given, so the diff shows only the agent's changes.
- **Sensitive findings** (auth, payments, database policies and secrets) always show the diff and ask for confirmation before reporting success, whatever other flags are set. If verify fails, the output says so plainly.
- **`launch-doctor report-false-alarm <ref>`** builds a GitHub issue body with the finding id, the version, the smallest code snippet (secrets masked) and a reason field, and prints a prefilled issue URL. Nothing is sent automatically: the user reviews it and submits it.

Builds on: `verify`, finding refs and snippets in fix prompts (R8), grade history and fingerprints (0.4.1), rule metadata (R3).

## M11: Production settings (opt-in, read-only; Supabase and Vercel first)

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
- **Effect on the report:** these results replace "not verified" for Production config from M1, and replace the matching manual checklist items when they ran.
- **Other providers:** Stripe and others come later, only if the maintainer asks.

## M12: Runtime security checks (a separate, optional package)

- **A separate package** (for example `@launch-doctor/runtime`), with Playwright as its own dependency. The main package only detects that it is installed.
- **The command:** `launch-doctor test <url>`.
- **Where it runs:** only against a local or preview URL, with test accounts the user provides through environment variables. Never against production accounts, and it never clicks anything destructive (delete, pay, send).
- **Checks:**
  - protected pages redirect or refuse when signed out;
  - logging out really ends the session (the old session cookie is rejected afterwards);
  - two accounts: user A can't load user B's records through pages or API routes;
  - the sign-up and sign-in pages load without errors.
- **An optional flows file** (`launchdoctor.flows.json`) lists URLs and which ones need sign-in. Without it, the endpoints come from the project model.

## M13: Custom rules (declarative only)

- **Custom rules in JSON or YAML** in the config file. They match on project-model facts (for example "endpoints under `/api/admin` must have a guard", forbidden imports in browser code, required environment variables) or on file patterns. Each has an id, severity, title, why, fix prompt and how to verify.
- **Validation:** custom rules are checked against the published config schema, and errors are reported clearly.
- **No JavaScript plugins.** This is a decision, not a gap: a security scanner must not run third-party code. A plugin would run with the user's rights on every scan (in hooks, in CI with repository tokens), which is exactly the kind of supply-chain risk Launch Doctor warns about. Declarative rules give the same reach over the project model without executing anything.

Builds on: the config file and schema (R7), the project model (R2).

## Not on the roadmap

- **A built-in AI model.** Launch Doctor stays deterministic and offline: the same code gives the same findings, nothing is sent to a model provider, and there is no per-scan cost. When a fix needs an AI, M10 hands the prompt to the AI tool the user already has.
- **Launch Doctor writing patches itself.** A scanner that edits auth, payment or database code on its own would need to be right about code it only partly understands, and a wrong patch there is worse than the original finding. Launch Doctor explains the problem, writes a precise fix prompt, and checks the result afterwards (`verify`, M10); the change is made by the user or by the AI tool they choose, and reviewed as a diff.
- **PHP and Laravel.** Doing it properly means a second parser, framework adapters and corpus apps for a language the tool is not built around, and a thin version would produce the false alarms and missed problems the corpus gate exists to stop. The stack is the one AI app builders mostly generate: JavaScript and TypeScript, then Python (M4).
- **Cloud IAM checks** (AWS, GCP, Azure roles and policies). They need credentials for the user's cloud account and a different kind of analysis, which breaks the local-first rule, and dedicated tools for it already exist. Launch Doctor reads only what is in the repository (M3) and, opt-in and read-only, a few provider settings (M11).
- **A multi-project dashboard.** A view across many projects needs a server and accounts, which is the cloud dashboard below under another name. Each project keeps its own history and badge ([0.4.1](../CHANGELOG.md)), and anyone who wants one view across projects can read the `--json` output.
- **Separate subcommands per category** (`launch-doctor secrets`, `launch-doctor payments`, and so on). The same result is available with `--only` and `--skip`, and one command with one report and two grades keeps what a scan means easy to explain. Subcommands would also let people run only the category they like and read a clean result as a clean project.
- **JavaScript plugins.** A scanner must not run third-party code (see M13). Custom rules are declarative.
- **A cloud dashboard or accounts.** Local-first is the point: the code never leaves the machine, and there is no account to create or breach. Teams share results through the GitHub Action, pull request comments, the job summary, SARIF and the committed checklist (M9).
- **A bundled Lighthouse.** It would bring a whole browser into the package for checks (performance and accessibility scores) that are not launch safety, and good tools for them already exist. At most, a later version could run Lighthouse if the user already has it installed.
- **SBOM and license checks.** They answer compliance questions, not the launch mistakes Launch Doctor looks for, and mature tools already do them well. M8 covers the supply-chain risks that hit small apps most (known vulnerabilities, made-up packages, install scripts, unpinned versions).
