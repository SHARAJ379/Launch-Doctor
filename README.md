# Launch Doctor

**A pre-launch checkup for vibe-coded apps: one command, an A-F grade, and a fix prompt for every problem.**

[![CI](https://github.com/SHARAJ379/Launch-Doctor/actions/workflows/ci.yml/badge.svg)](https://github.com/SHARAJ379/Launch-Doctor/actions/workflows/ci.yml)
[![npm version](https://img.shields.io/npm/v/launch-doctor)](https://www.npmjs.com/package/launch-doctor)
[![Node](https://img.shields.io/badge/node-%3E%3D22-339933)](https://nodejs.org/)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue)](LICENSE)

![Launch Doctor demo: npx launch-doctor --demo, then npx launch-doctor prompt 1 --demo](https://raw.githubusercontent.com/SHARAJ379/Launch-Doctor/main/docs/demo/demo.gif)

*`npx launch-doctor --demo` scans a sample app full of mistakes: six critical problems, Security basics F. `prompt 1` prints the fix prompt for the first one.*

Launch Doctor scans your project for common problems that hurt apps after launch: leaked API keys, databases anyone can read, endpoints that let one user reach another user's data, payments that can be faked, emails that land in spam, AI endpoints that can run up your bill, missing legal pages, and leftover template defaults. It is built for developers who ship with AI coding tools (Claude Code, Cursor, Lovable, Bolt, Windsurf) and may not read every line of generated code. Every finding is explained in plain English and includes a prompt you can paste straight back into your AI assistant. It has no runtime dependencies, requires no account, sends no telemetry, and your code never leaves your machine.

## What it checks, and what it doesn't

**It checks**
- **Keys:** provider API keys and private keys written in code, secrets in public variables (`VITE_`, `NEXT_PUBLIC_` and similar), committed `.env` files.
- **Database rules:** Supabase Row Level Security and policies, Supabase Storage, Firebase rules, Convex and Appwrite permissions.
- **Access patterns:** endpoints that change data without checking who is calling, and records loaded by id without an owner check, one handler at a time.
- **Payments:** Stripe, Lemon Squeezy and Paddle webhooks that don't verify the signature, or verify the wrong body; Razorpay payments never verified on the server.
- **AI costs:** paid AI endpoints anyone can call, with no sign-in or rate limit, and AI keys used from the browser.
- **Launch readiness:** email sender setup, error tracking, legal pages, account deletion, template leftovers. `scan <url>` also checks the deployed site for exposed files, source maps and open Supabase tables.

**It does not check**
- XSS, SQL injection, CSRF, SSRF, `eval` or any other code-level vulnerability.
- Known vulnerabilities in your dependencies (use `npm audit`, Dependabot, Socket or Snyk).
- Your business logic, or anything that needs the app running or a real sign-in.
- Production settings: your host's environment variables and the Supabase, Firebase and Stripe dashboards.
- It is not a penetration test or a security review. An A means none of the problems above were found, not that the app is secure.

## Quick start

1. In your app's folder, run `npx launch-doctor` (Node.js 22 or newer). Try `npx launch-doctor --demo` first to see a sample app full of mistakes.
2. Read the verdict and the two grades: Security basics, and Launch readiness.
3. Fix the problems under FIX THESE FIRST, one at a time: `npx launch-doctor prompt 1 --copy` puts the first fix prompt on your clipboard to paste into Claude Code, Cursor, Lovable or Bolt. Every prompt is also in `LAUNCH_FIXES.md`.
4. If a key leaked, rotate it first: the report says where (a link to the provider's page when it knows one).
5. Run `npx launch-doctor` again and watch the grade change. `--verbose` shows every finding.

On a Node.js version older than 22 it says so, with how to update, and stops. The automated tests run on Node.js 22 and 24.

More: [all commands and options](docs/cli.md) · [CI and pull request comments](docs/ci.md) · [hooks and the MCP server](docs/ai-tools.md) · [configuration](docs/configuration.md).

## Read this first

Launch Doctor is a **quick checklist with teeth, not a security audit**. Please trust it accordingly:

- **It reads your code with pattern rules.** It does not run your app, log in, or understand your business logic. It will sometimes flag code that is fine (a false alarm) and sometimes miss a real problem.
- **It cannot see your production settings.** Environment variables in Vercel or Netlify, and settings in the Supabase, Firebase or Stripe dashboards, are invisible to it. A typo in a production key or URL will not be caught.
- **A grade A means "none of the problems we look for were found"**, not "your app is secure".
- **It is new.** Version 0.x, first released in November 2026, maintained by one person. The checks are tested (see [How it is tested](#how-it-is-tested)), but it has not yet been used on many real projects, so expect rough edges and please [report them](#found-a-wrong-finding).

The full list is in [What it cannot do](#what-it-cannot-do).

## Example output

This is the short report `npx launch-doctor --demo` prints in an 80-column terminal. It shows the verdict, a Security basics grade and a Launch readiness grade, the three things to fix first, a one-line count of everything else, and what to do next. `--verbose` prints the full report with every category and every finding (`--ci`, `--changed`, `--staged`, `--pr-comment` and `scan <url>` always print the full report). On a real project, the Next lines also point to `LAUNCH_FIXES.md`, which starts with one prompt for all the critical problems, and to `--report`, which writes every finding explained to `.launchdoctor/report.md`. The banner only appears in an interactive terminal; in a pipe, in CI or with `--no-banner` the report starts at the "Launch Doctor" line (with `--demo`, after the "Demo:" line). In a wider terminal the header lists the whole stack instead of "+2".

```

  Demo: scanning a sample app with the usual weekend-project mistakes…

  ██╗      █████╗ ██╗   ██╗███╗   ██╗ ██████╗██╗  ██╗
  ██║     ██╔══██╗██║   ██║████╗  ██║██╔════╝██║  ██║
  ██║     ███████║██║   ██║██╔██╗ ██║██║     ███████║
  ██║     ██╔══██║██║   ██║██║╚██╗██║██║     ██╔══██║
  ███████╗██║  ██║╚██████╔╝██║ ╚████║╚██████╗██║  ██║
  ╚══════╝╚═╝  ╚═╝ ╚═════╝ ╚═╝  ╚═══╝ ╚═════╝╚═╝  ╚═╝

  ██████╗  ██████╗  ██████╗████████╗ ██████╗ ██████╗
  ██╔══██╗██╔═══██╗██╔════╝╚══██╔══╝██╔═══██╗██╔══██╗
  ██║  ██║██║   ██║██║        ██║   ██║   ██║██████╔╝
  ██║  ██║██║   ██║██║        ██║   ██║   ██║██╔══██╗
  ██████╔╝╚██████╔╝╚██████╗   ██║   ╚██████╔╝██║  ██║
  ╚═════╝  ╚═════╝  ╚═════╝   ╚═╝    ╚═════╝ ╚═╝  ╚═╝
  Launch Doctor v0.4.8 · my-weekend-saas · 13 files · Vite, React, Supabase +2

  NOT READY TO LAUNCH: 6 critical problems

  Security basics   F   6 critical · 3 warnings
  Launch readiness  D   13 polish items

  FIX THESE FIRST

  1. Anyone can use your Stripe account: the live secret key is in your code
     src/lib/stripe.ts:1  sent to every visitor's browser
     Rotate the key first: https://dashboard.stripe.com/apikeys

  2. Anyone can run up your OpenAI bill: the key is public in your website
     .env:3  VITE_OPENAI_API_KEY is copied into your site's JavaScript
     Rotate the key first: https://platform.openai.com/api-keys

  3. Anyone can read, change or delete every row in the profiles table
     supabase/migrations/20260101000000_init.sql:1  Row Level Security is off

  Also: 3 more critical · 3 warnings · 13 polish items · 14 to check yourself

  Next
    npx launch-doctor prompt 1 --demo --copy   copy the fix prompt for 1
    npx launch-doctor --demo --verbose         the full report
    On your own project, every fix prompt is saved to LAUNCH_FIXES.md.

  Wrong finding? https://github.com/SHARAJ379/Launch-Doctor/issues
```

`npx launch-doctor prompt 1 --copy` puts fix prompt 1 on the clipboard and tells you which finding it is for. In an empty folder, or in a project in a language the checks don't read (Rust, Java, .NET and so on), Launch Doctor explains that instead of showing a grade.

## What it checks

| Category | What it catches | Severity range |
|---|---|---|
| Secrets & keys (`secrets`) | Stripe, Clerk, OpenAI, Anthropic, OpenRouter, Groq, Hugging Face, Supabase, AWS, GitHub, Slack, SendGrid, Resend, Paddle, Convex, Appwrite, and Lemon Squeezy keys in code; Supabase `service_role` keys; private keys; database URLs with passwords; secrets in `NEXT_PUBLIC_` / `VITE_` / `EXPO_PUBLIC_` variables; keys in mobile app code (they ship inside the app); `.env` files committed or not in `.gitignore`; with `--history`, keys still in git history | Warning to critical |
| Database & backups (`database`) | Supabase tables without Row Level Security; policies that let anyone write (`using (true)`); write policies open to any signed-in user; read policies that let any signed-in user read every row (`for select to authenticated using (true)`, or `using (auth.role() = 'authenticated')`); read policies that let anyone read every row (`for select using (true)`) of a table whose name suggests personal data (orders, messages, profiles and similar; other tables get a reminder to check); public Supabase Storage buckets (in SQL migrations, `supabase/config.toml` or `createBucket`) whose names suggest private files, and storage policies that let signed-out visitors upload, replace or delete files; Firebase test-mode or open rules; Convex mutations and actions anyone can call without signing in; Appwrite permissions that let anyone (or every signed-in user) change data; SQLite on serverless hosting; `prisma db push` / `--accept-data-loss` instead of migrations | Warning to critical |
| Access control (`access`) | Next.js Server Actions and API routes (Next.js, Express, tRPC, FastAPI, Flask, Django) that change data without checking who is calling, in apps that have accounts; signed-in handlers that load or change a record by an id from the request with no owner filter, owner comparison, permission helper or admin check (an IDOR); roles or plans read from Supabase `user_metadata` or Clerk `unsafeMetadata`, which users can edit; whole request bodies saved to the database (mass assignment) and DRF serializers with `fields = "__all__"`; admin checks that only exist in browser code; JWTs decoded without verifying, or the `none` algorithm; `supabase.auth.getSession()` trusted in server code | Warning to critical |
| Payments (`payments`) | Stripe, Lemon Squeezy, and Paddle webhooks that don't verify the signature (each route checked separately); webhooks or global `express.json()` that parse the body before verifying, or sign re-encoded JSON; no webhook at all; Razorpay payments never verified on the server | Warning to critical |
| AI & API costs (`costs`) | Paid AI or SMS APIs called from the browser; `dangerouslyAllowBrowser: true`; AI endpoints with no login check (middleware only counts if it really blocks `/api`); no real rate limiter | Warning to critical |
| Email delivery (`email`) | Resend's test sender; personal Gmail SMTP; sender domains that don't exist; missing SPF or DMARC (live DNS check); a checklist reminder when Supabase Auth still uses its built-in test mailer | Warning |
| Errors & monitoring (`monitoring`) | No error tracking or crash reporting (Sentry, PostHog, Crashlytics, and others); no error boundary or `error.tsx`, so crashes show a blank page | Warning |
| Legal & trust (`legal`) | No privacy policy, terms, refund policy, or contact page; no way for users to delete their account; a store app with no privacy policy link; a checklist reminder about cookie consent when analytics set cookies | Warning |
| First impressions (`first-impressions`) | "Vite + React" / "Create Next App" titles and descriptions; Vite favicon; Lovable default meta tags; no description or social preview image; hard-coded `localhost` URLs. For mobile apps: placeholder app IDs (`com.anonymous...`), cleartext HTTP on Android, `NSAllowsArbitraryLoads` on iOS, development addresses like `10.0.2.2` | Warning |

Most categories also add **"check yourself"** items for things code cannot show, such as automated database backups, provider spending limits, a real test purchase, uptime monitoring, switching Clerk to a production instance, and the app store listing and privacy forms.

Monitoring, legal, and first impressions checks run on web apps (a frontend framework, server routes, or an `index.html`) and on mobile apps (Expo and React Native), which get mobile versions of them: crash reporting, a privacy policy link for the stores, app ID and network security settings, and a store-readiness checklist. Command-line tools and libraries skip them automatically. In a monorepo with a website and an app, both sets run. A folder inside your project that is a separate git repository (it has its own `.git` folder and isn't a submodule) is left out, and the report says so.

## Live site scan

`npx launch-doctor scan https://myapp.com` checks your deployed site from the outside: files that should not be public (`/.env`, `/.git`, SQL backups), source maps, API keys in the JavaScript every visitor downloads, Supabase tables anyone can read, and HTTPS and security headers. It makes a few dozen ordinary `GET` requests and never changes anything. Only scan sites you own or are allowed to test. Details: [docs/live-scan.md](docs/live-scan.md).

## Grading

The report shows two grades: **Security basics** (secrets, database, access control, payments, AI costs) and **Launch readiness** (email, monitoring, legal, first impressions). The first is called Security basics, not Security, because it never looks at XSS, SQL injection or other code vulnerabilities, or at vulnerable dependencies: an A there means the basics are in place, not that the app is secure. When it is A or B, the report says so in one line, and `--report` lists everything the scan can't see. In `--json` the field is still `grades.security`. Each is worked out from its categories with the same rules as the overall grade below, which `--verbose` and `--json` still show.

- **Category score** = 100 − 50 per critical finding − 15 per warning.
  - Any critical finding caps the category at 39, which is an F.
  - Without a critical finding the score never drops below 40, so warnings alone cannot produce an F.
- **Overall score** is the weighted average of the categories that ran:
  - Weights: secrets (3), database (3), access control (3), payments (3), costs (2), email (1), monitoring (1), legal (1), and first impressions (1).
  - Categories that do not apply, or are skipped with `--only` / `--skip`, are excluded.
- **Caps on the overall score:**
  - Any critical finding anywhere caps the overall score at 39 (F).
  - Any warning caps it at 89, so an A requires zero warnings and zero critical issues.
- **Grade tiers:** A ≥ 90, B ≥ 75, C ≥ 60, D ≥ 40, F < 40.
- "Check yourself" items do not alter the numerical grade. Baseline findings count toward the grade for awareness, but are ignored by the `--ci` exit code.

## Commands

| Command | What it does |
|---|---|
| `npx launch-doctor [folder]` | Check a project: the short report, and `LAUNCH_FIXES.md` with a fix prompt for every problem |
| `npx launch-doctor --verbose` | The full report: every category and every finding |
| `npx launch-doctor --report` | Write `.launchdoctor/report.md`: every finding explained, with its fix prompt number |
| `npx launch-doctor explain <n>` | What finding n means, how to confirm it and how to fix it |
| `npx launch-doctor --demo` | Check a built-in sample app full of mistakes |
| `npx launch-doctor prompt <n> --copy` | Copy fix prompt n to the clipboard |
| `npx launch-doctor --ci` | Exit with code 1 on critical problems, for CI |
| `npx launch-doctor scan <url>` | Check your deployed site from the outside |
| `npx launch-doctor init` | Create `.launchdoctorignore` and a GitHub Actions workflow |
| `npx launch-doctor init --mcp` | Print the setup for Claude Code, Cursor and Claude Desktop |
| `npx launch-doctor init --hooks` | Check every AI edit and every commit (`--upgrade` moves them to a new version) |

Every option, the exit codes and the rarely used flags (`--history-depth`, `--config-from`, `--sarif` and others) are in [docs/cli.md](docs/cli.md).

## Use it inside Claude Code / Cursor

Launch Doctor is also an MCP server, so your AI coding tool can run the checks, read the findings and fix them with you. Set it up in your project folder:

```bash
claude mcp add launch-doctor -- npx -y "launch-doctor@0.4.8" mcp
```

On native Windows (PowerShell or cmd), use `claude mcp add launch-doctor -- cmd /c npx -y launch-doctor@0.4.8 mcp` instead: Claude Code needs `cmd /c` there to start `npx`.

`npx launch-doctor init --mcp` prints that command and ready JSON for Cursor (`.cursor/mcp.json`) and Claude Desktop; it changes nothing. Then ask, for example:

- *"Run Launch Doctor on this project and fix what you can, one task at a time."* It scans, then `fix_plan` groups the findings by root cause and puts the tasks in order (a leaked key is rotated before it is removed from the code). The AI tool does each `code change` task with `fix_prompt` and its own editing tools, checks it with `verify_fix`, and stops at a `needs a human` task (a dashboard setting, a key rotation, legal text) to tell you what to do.
- *"What is the quickest way to get this from an F to a B?"* `grade_path` names what holds the grade down and the fewest findings to fix for each better grade.
- *"Is this ready to launch? What could Launch Doctor not check?"* `scan_project`, then `coverage`: which checks ran, which files were left out, what it cannot see in this stack, and the checklist to do by hand.
- *"I fixed the Stripe key. Did it work?"* `verify_fix` scans the whole project again and answers `fixed`, `still_present`, `moved`, `fixed_but_new_findings` or `could_not_check` (the check did not look at it, so it is not proof of a fix).

| Tool | Use it to |
|---|---|
| `scan_project` | check a folder: the two grades, the counts and the first 25 findings, each with an id |
| `list_findings` | page through every finding (filters, a cursor): ids, titles, file and line |
| `fix_plan` | see what to fix first: tasks grouped by root cause, in order, each `code change` or `needs a human`, with an effort band |
| `explain_finding` | understand one finding, and when it is a false alarm |
| `fix_prompt` | get the fix for one finding, written for an AI coding tool |
| `verify_fix` | check that one fix worked, from a whole-project read |
| `rescan` | quickly re-check some files, or the ones changed since the last commit |
| `grade_path` | see what holds the grade down, and the fewest fixes that reach each better grade |
| `compare` | see what is new, fixed or unchanged since the session began, or since the last recorded grade |
| `coverage` | see what the scan checked and could not see: categories, files, limits, blind spots, the checklist |
| `grade_history` | read the grades saved with `--record` |
| `scan_url` | check a deployed site from the outside (the only tool that uses the network) |
| `list_checks` | list the categories and every finding id |

Clients that support MCP prompts also offer two ready-made requests. **`fix-my-app`** runs the loop above: scan, plan, fix one task, check it with `verify_fix`, repeat, and stop at any task that needs a person. **`launch-check`** changes nothing: it scans, runs `coverage`, and lists what to check by hand and what Launch Doctor could not see. In Claude Code they are slash commands named after the server, for example `/mcp__launch-doctor__fix-my-app`. A client without prompt support loses only that shortcut: the server's own instructions describe the same loop, and every tool works on its own. `fix_plan`, `verify_fix`, `grade_path`, `compare`, `coverage`, `list_findings` and the prompts are new in 0.4.6, so they have been tried less than the older tools (see [How it is tested](#how-it-is-tested)).

The server only reads your project folder, writes nothing, never returns secret values (only the file, the line and a masked hint), and uses the network only when you ask it to check a live site with `scan_url`. The tools and their options: [docs/ai-tools.md](docs/ai-tools.md#mcp-server).

## Using with AI coding tools

`LAUNCH_FIXES.md` starts with one prompt for all the critical problems, then has one prompt per problem with the file, the line and the risk in plain English. Paste them one at a time into Claude Code, Cursor, Windsurf, Lovable or Bolt, or copy one with `npx launch-doctor prompt <n> --copy`. `npx launch-doctor init --hooks` makes Claude Code and Cursor run the check after every edit, and `npx launch-doctor mcp` lets your AI tool run it itself. Details: [docs/ai-tools.md](docs/ai-tools.md).

## Documentation

- [CLI reference](docs/cli.md): every command, option and exit code
- [Configuration](docs/configuration.md): `.launchdoctorignore`, inline ignores, the baseline, grade history and the badge
- [CI integration](docs/ci.md): GitHub Actions, SARIF code scanning, scheduled monitoring and pull request comments
- [AI coding tools](docs/ai-tools.md): Claude Code, Cursor and others, hooks and fast mode, the MCP server
- [Live site scan](docs/live-scan.md): what `scan <url>` checks
- [How it works](docs/how-it-works.md): the analysis pipeline and the fix loop
- [Using it as a library](docs/library.md) (experimental)
- [Coverage](docs/coverage.md), [roadmap](docs/roadmap.md) and [architecture](docs/architecture.md)

## Privacy and network use

Launch Doctor analyzes your codebase locally on your device. Your source code, findings, and credentials are never uploaded to any remote server. Detected secrets are masked in reports (for example, `sk_live_…exe9`).

- **Email DNS validation:** This is the only network check a folder scan performs. When your project sends transactional email and a domain is identified (either discovered in code or specified via `--domain`), Launch Doctor queries your system DNS resolver for NS and TXT records (including root SPF, `send.<domain>`, `_dmarc.<domain>`, and common DKIM selectors). No code or private data is transmitted. Pass `--offline` to disable DNS lookups entirely. The `--demo` command never touches the network.
- **Live site scan (`scan <url>`):** sends ordinary `GET` requests to the address you give, to the JavaScript files and source maps that page loads (which may be on another domain, such as a CDN), and to your Supabase project when the page uses one. For the Supabase test it sends the public anon key it found in your page back to your own Supabase project. Nothing else is sent, and nothing is uploaded. When the address you give is a public site, the scan never sends a request to a private or local network address (your router, the cloud metadata address, `localhost`), even if the page or a redirect points there; you can still scan your own dev server by giving its address. Each request connects only to the address that was checked for it, so a DNS server can't switch it to a private one afterwards (DNS rebinding). See [SECURITY.md](SECURITY.md) for the details.
- **No telemetry:** Launch Doctor does not collect usage data or phone home.
- **Git history analysis (`--history`):** Runs local `git log` commands directly on your system without network requests.
- **Pull request comments (`--pr-comment`):** calls the GitHub API with the workflow's token to read the pull request's changed files and post comments. It only runs on GitHub Actions and sends finding titles, explanations, fix prompts and file paths, never your source code.
- **MCP server (`mcp`):** talks to your AI tool over stdin and stdout only; it opens no port. Its project tools make no network requests at all (no email DNS lookups) and only read inside the folder the server started in. Only `scan_url` uses the network: the requests to the site you name, which must be a public site.
- **Hooks (`init --hooks`):** the hooks themselves make no network requests beyond `npx --yes "launch-doctor@X.Y.Z"` (the exact version that set them up), which downloads the package from the npm registry the first time if it isn't installed. `--changed` and `--staged` skip the email DNS lookups.
- **Grade history and badge (`--record`):** written to `.launchdoctor/` in your project. No badge service is involved and nothing is sent anywhere.
- **Scheduled monitoring (`init --monitor`):** the workflow runs on GitHub's servers and makes the same requests as the commands it runs (`npx`, the email DNS lookups, and `scan` when `LAUNCH_DOCTOR_URL` is set), then pushes its commit to the `launch-doctor-grades` branch of your repository.
- **Package installation:** standard `npx` retrieval via the npm registry.

## What it cannot do

Launch Doctor is useful because it is fast and specific. That also means it has clear blind spots. If any of these matter for your app, use another tool or a human review as well.

**Fast mode and hooks check less than a full scan**
- `--changed`, `--staged` and the hooks report only on the files that changed, so project-wide problems and anything caused by a change in another file are missed. See [Hooks and fast mode](docs/ai-tools.md#hooks-and-fast-mode) for the list. They are a safety net while you work, not a replacement for a full run before launch.

**It doesn't see your running app or your production settings**
- Production environment variables (Vercel, Netlify, Render and others) are invisible. A malformed URL, a wrong key or a bad model name in production will not be caught.
- Settings made in the Supabase, Firebase or Stripe dashboards are invisible. Tables created in the Supabase dashboard (rather than in SQL migrations in your repo) can't be checked for Row Level Security from the code, so you only get a reminder (`scan` can at least test whether they can be read on your live site). The same goes for Storage buckets made public in the dashboard: you get a checklist item to review them.
- It doesn't run your app, call your API or read your logs (apart from the `GET` requests of `scan`), so errors that only happen at runtime are not found.

**It doesn't do a full security review**
- Its authorization checks (the `access` category) look for specific, common patterns, not every way access control can fail. They follow one handler at a time: a sign-in check, an owner filter or a permission check done somewhere they can't see (a shared data-access layer, a database rule set up in a dashboard, an ORM extension) is invisible to them, so they may raise a false alarm. Endpoints that are meant to be public (sign-in, webhooks, `subscribe`, `contact_submit`, `newsletter_signup`, `join_waitlist` and similar forms) are skipped by name or URL, but only when the name is the action itself: `subscribers_delete`, `contacts_export` or `feedback_admin_list`, or anything else that also says delete, update, edit, export, list, admin, remove or all, is still checked. A handler that compares the wrong ids, checks the wrong role, or writes something harmless-looking next to the real query may pass. Express handlers are only analysed when they are written inside the `app.get(...)` / `router.post(...)` call; handlers defined in another file and registered by name are not followed. Sign-in middleware added with `app.use(...)` covers only the routes registered after it in the same file; middleware registered in another file is not tracked. A sign-in helper only counts when it appears in the code (an import alone doesn't count), but a call whose result is never checked still counts. Apart from that, the access-control rules it understands are Supabase RLS in SQL files, Firebase rules files, Appwrite permissions, and whether Convex functions check who is calling.
- It doesn't look for XSS, SQL injection, CSRF, SSRF or similar code-level vulnerabilities.
- It doesn't check your dependencies for known vulnerabilities. Use `npm audit`, `pip-audit` or Dependabot for that.
- It is not a penetration test, and its legal-page checks are reminders, not legal advice.

**It decides by patterns, so it can be wrong both ways**
- Logins, rate limiters and webhook checks are recognised by common names and libraries. Code written in an unusual way may be reported as missing (a false alarm), and code that only looks right may pass (a miss).
- Route analysis follows local imports 2 levels deep. Dynamic imports and unusual route shapes may not be followed.
- API-only backends can get legal-page warnings (privacy policy, terms) that may not apply to them.
- A folder with very little code (for example only a README) can get an A, because there was nothing to find.

**Coverage depends on your stack**
- **Deepest:** JavaScript and TypeScript web apps (Next.js, Vite/React, Express and similar), with Supabase, Firebase, Prisma, Stripe, Razorpay, and the common AI and email providers.
- **Good:** Python (FastAPI, Flask, Django): secrets, AI costs, Stripe webhooks, Supabase and the web-app checks. Clerk, Convex, Appwrite, Paddle and Lemon Squeezy have their own checks (new in 0.3.0, so less tried than the ones above).
- **Mobile (new in 0.3.0):** Expo and React Native apps get mobile versions of the checks. Launch Doctor reads the Expo config (`app.json`, `app.config.*`), `AndroidManifest.xml` and `Info.plist`; Gradle and Xcode project files are not read, and native Swift, Kotlin and Java code is not scanned at all.
- **Basic:** Ruby, PHP and Go are scanned for hard-coded secrets and a few patterns, but their frameworks and dependency files are not understood.

**It skips some files**
- `node_modules`, `dist`, `build`, `out`, `coverage`, `vendor`, `venv`, `target`, `generated` and a few other build or dependency folders, and hidden folders other than `.github` (such as `.venv`, `.next` and Launch Doctor's own `.launchdoctor`).
- Files over 1 MB, minified `.min.js` files, source maps and binary files.
- Everything after the first 20,000 files, or after 128 MB of text in total (the report says when either happens).
- Symlinks, FIFOs and other special files.

For apps that handle significant money or sensitive personal or health data, use Launch Doctor as a first pass and get a human security review.

## How it is tested

- 637 automated tests run on every change, on Windows, macOS and Linux, with Node.js 22 and 24 (a few need FIFOs, Linux or a POSIX shell, and are skipped where those are missing).
- The MCP tools added in 0.4.6 (`fix_plan`, `verify_fix`, `grade_path`, `compare`, `coverage`, `list_findings`) and the two prompts are tested for bad and missing arguments, unknown and out-of-date ids, an empty folder, a folder deleted between calls, concurrent calls, a call while a scan runs, cancellation, Windows paths, and a project with 5,000 findings (every answer stays under its size cap). A seeded fuzz test sends malformed JSON-RPC and checks that the server never exits and writes only valid JSON-RPC, and `grade_path` is compared with every set of fixes on small reports, so it cannot disagree with the real grade. Eight real sessions in Claude Code on the demo app are recorded in [docs/audits/2026-12-mcp-real-client-check.md](docs/audits/2026-12-mcp-real-client-check.md). These tools have been used much less than the older checks, and not with other AI tools.
- A stress-test harness (`scripts/stress/`, see [CONTRIBUTING.md](CONTRIBUTING.md#stress-tests)) runs Launch Doctor against hostile inputs: repositories whose git settings try to run programs, symlink loops and FIFOs, files built to make a regular expression backtrack, terminal escape sequences, hostile servers for `scan`, and MCP requests to private addresses. Before 0.4.0 it found 10 security problems; each is fixed and has a regression test, and the whole suite now passes on Windows and Linux.
- Every check that existed in 0.2 has been confirmed against a small project (or fake site) that contains exactly that problem, and every command in this README has been run (the `scan` examples against a local test site rather than a real one).
- The features new in 0.3.0 (the GitHub Action, the MCP server, mobile apps, and Clerk, Convex, Appwrite, Paddle and Lemon Squeezy) have their own tests and were spot-checked by hand, which found and fixed two bugs before release. They have been tried less than the older checks. Posting pull request comments is tested against a fake GitHub API; it has not yet run on many real pull requests.
- The access-control category (new in 0.4.0) has 49 tests of its own, covering each rule and the correct patterns it must accept. It was also run on eight public open-source apps: Vercel's AI Chatbot, Taxonomy, Vercel's Next.js Subscription Payments starter, Next.js SaaS Starter, BoxyHQ SaaS Starter Kit, Documenso, the FastAPI full-stack template and OWASP Juice Shop. That turned up false alarms with six causes: admin-only FastAPI routes, admin-only tRPC procedures, a cookie mistaken for a database write, ownership checked by an earlier query in the same handler, ownership left to a helper called with the user's id, and a browser token library in a frontend it doesn't recognise. Each cause was fixed and has a regression test. What remains is one finding on a FastAPI route that has no sign-in check but is only mounted in local development, and one on Juice Shop decoding a token to show the login time; both match what the code does. It did not find Juice Shop's deliberate basket IDOR, because those handlers are registered from another file. A code review before merging found ten more problems (findings it should have raised but didn't, Python findings pointing at the wrong line, and a passed line shown for apps where nothing was checked); each is fixed and has a test.
- A test set of 50 public open-source apps (Next.js, AI chat apps, Vite and React, SvelteKit, Remix, Express, FastAPI, Django, Flask, Firebase and a Stripe sample) is scanned whenever a rule changes, and the results are compared with a saved snapshot, so each change shows exactly which findings it added or removed. The apps are cloned at pinned commits by `scripts/corpus.mjs` and none of their code is stored in this repository (see [CONTRIBUTING.md](CONTRIBUTING.md#testing-against-real-apps)). The first run turned up 13 causes of false alarms, such as a committed `.env` that only held placeholders being called critical, Stripe webhooks verified in Python or Ruby being called unverified, and Supabase's public local-development keys being called leaked service keys. Each was fixed and has a regression test (`test/real-app-false-alarms.test.ts`). I read every critical finding and every access-control finding on those apps; the common project-wide warnings (no error tracking, no privacy policy and similar) were only spot-checked, so some false alarms in them may remain. Many of the apps are starters and samples that are not meant to be launched as they are, so a low grade for one of them is often right.
- Every bug fix gets a regression test, so the same mistake doesn't come back.
- **Measured accuracy:** on 12 of those apps, every critical and warning finding was read and labelled by hand. On 0.4.7, 91% of the judged findings were real problems (88% in the security categories), with 7 false alarms. 0.4.8 fixes six of them (the seventh was a wrong label), so the same 12 apps now show none; that number is tuned to the sample, so treat 91% as the honest estimate for apps it hasn't seen. Recall is only known against the problems the labeller found. The method, the numbers per category, every false alarm, and the real problems it doesn't look for (SQL injection, `eval`, vulnerable dependencies) are in [docs/accuracy.md](docs/accuracy.md).
- What hasn't happened yet is wide real-world use. Most false alarms are found when the tool meets code written differently from what it has seen, so your reports make the biggest difference.

## Found a wrong finding?

If Launch Doctor reports something that is fine, misses a real problem, or crashes, please open an issue: [report a false alarm](https://github.com/SHARAJ379/Launch-Doctor/issues/new?template=false_positive.yml) or [report a bug](https://github.com/SHARAJ379/Launch-Doctor/issues/new?template=bug_report.yml). A short code snippet that reproduces it (with any keys removed) is the most helpful thing you can include. Fixes are released as small patch versions.

Meanwhile you can silence a finding with `.launchdoctorignore` or an inline `launch-doctor-ignore` comment (see [Configuration](docs/configuration.md)).

## Roadmap

What comes next (the 0.5.0 engine rewrite, then milestones such as coverage reporting, more rules for the mistakes AI tools make, opt-in supply-chain and production-settings checks), and what is deliberately not planned, is in [docs/roadmap.md](docs/roadmap.md). What is checked today, mapped to the OWASP Top 10, and what is not covered, is in [docs/coverage.md](docs/coverage.md). Done so far:

- [x] Live URL inspection (`launch-doctor scan <url>`: exposed `.env`, source maps, security headers, open Supabase tables via anonymous key)
- [x] GitHub Action that posts a summary and inline fix prompts on pull requests ([Pull request comments](docs/ci.md#pull-request-comments))
- [x] Model Context Protocol (MCP) server for direct Claude Code and Cursor integration ([MCP server](docs/ai-tools.md#mcp-server))
- [x] Extended provider coverage (Clerk, Convex, Appwrite, Lemon Squeezy, Paddle)
- [x] Mobile framework support (Expo, React Native)
- [x] Grade history, a README badge and weekly monitoring ([Grade history and badge](docs/configuration.md#grade-history-and-badge), [Scheduled monitoring](docs/ci.md#scheduled-monitoring))

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md) for local environment setup, architecture notes, and instructions on creating new checks. All contributors are expected to adhere to the [Code of Conduct](CODE_OF_CONDUCT.md).

## Contributors

Thanks to everyone who has helped build Launch Doctor. Contributors are listed here once their pull request is merged.

- [@SHARAJ379](https://github.com/SHARAJ379): creator and maintainer
- [@namaysingh3925](https://github.com/namaysingh3925): early development (many early commits were made from his machine)

Want to be on this list? Reporting a false alarm with a small example is a great first contribution, and issues labelled `good first issue` or `help wanted` are a good place to start once there are some.

## Security

Please do not report security vulnerabilities in public issues. Refer to [SECURITY.md](SECURITY.md) for instructions on confidential disclosure.

## License

[MIT](LICENSE)
