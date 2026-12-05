# Real-client check of the 0.4.5 MCP server

Part of the [Launch Doctor](../../README.md) documentation. Run on 5 December 2026, on the package built from `main` after the last tool and the prompts were merged (commit ff3d9e4; the `package.json` version was still 0.4.4, because the version bump is the last pull request). The design the tools follow is in [mcp-tools.md](../mcp-tools.md); how to use them is in [ai-tools.md](../ai-tools.md#mcp-server).

**What was checked:** that the packed package works as an MCP server for a real client (Claude Code), and that a session that starts the `fix-my-app` prompt follows the fix loop on a sample app. It is **one run, with one model, on one sample app**. It is evidence that the flow works from end to end; it is not a measurement of how well it works.

## Setup

- Claude Code 2.1.334, Node.js v24.19.0 on Windows, model claude-sonnet-5-5 (the one Claude Code picked).
- `npm pack` made `launch-doctor-0.4.4.tgz`; it was installed with `npm install` into an empty temporary folder, so what ran is the packed package (`dist/src`), not the working copy.
- The sample app is the package's own demo project (the "my-weekend-saas" app that `launch-doctor --demo` scans: Vite, React, Supabase, Stripe, an OpenAI key in a public variable), copied to a second temporary folder and put under git so the changes can be seen.
- The server was registered for that folder only: `claude mcp add --scope local launch-doctor-rc -- node <the installed bin.cjs> mcp`, run inside the app folder. `claude mcp list` showed it as connected. The user-scope configuration was not changed (a `launch-doctor` entry that was already there stayed as it was and was not used). Afterwards `claude mcp remove launch-doctor-rc -s local` took the entry out again. (A first registration in the wrong temporary folder, the package folder, was removed before the session.)
- The session: `claude -p "/mcp__launch-doctor-rc__fix-my-app" --output-format stream-json --verbose --permission-mode acceptEdits --allowedTools mcp__launch-doctor-rc Read Edit Write Glob Grep`, started in the app folder. Claude Code lists the server's two prompts as slash commands (`/mcp__launch-doctor-rc__fix-my-app` and `/mcp__launch-doctor-rc__launch-check`), and the slash command started the flow.

## What Claude Code did

| # | Call | Arguments | Result |
|---|---|---|---|
| 1 | `ToolSearch` | select:mcp__launch-doctor-rc__scan_project,mcp__launch-doctor-rc__fix_plan,mcp__launch-doctor-rc__fix_prompt,mcp__launch-doctor-rc__verify_fix |  |
| 2 | `fix_plan` | {} | grade F, 26 tasks (16 code change, 10 needs a human); first: Lock down the notes table |
| 3 | `fix_prompt` | {"id":"9f6f81d6"} | the fix prompt for supabase-open-policy |
| 4 | `fix_prompt` | {"id":"706fe817"} | the fix prompt for supabase-rls-missing |
| 5 | `fix_prompt` | {"id":"8bed5f01"} | the fix prompt for stripe-webhook-unverified |
| 6 | `Read` | supabase/migrations/20260101000000_init.sql |  |
| 7 | `Read` | supabase/functions/stripe-webhook/index.ts |  |
| 8 | `Write` | supabase/migrations/20260102000000_lock_down_rls.sql |  |
| 9 | `Write` | supabase/functions/stripe-webhook/index.ts |  |
| 10 | `verify_fix` | {"ref":"9f6f81d6"} | **still_present** (supabase-open-policy); check database: ran |
| 11 | `verify_fix` | {"ref":"706fe817"} | **fixed** (supabase-rls-missing); check database: ran |
| 12 | `verify_fix` | {"ref":"8bed5f01"} | **fixed** (stripe-webhook-unverified); check payments: ran |
| 13 | `Edit` | supabase/migrations/20260101000000_init.sql |  |
| 14 | `Edit` | supabase/migrations/20260102000000_lock_down_rls.sql |  |
| 15 | `verify_fix` | {"ref":"9f6f81d6"} | **fixed** (supabase-open-policy); check database: ran |

(`ToolSearch` is Claude Code loading the tool definitions it had not loaded yet. File paths are relative to the app; the results of file reads and edits are left out.)

## Result

- The session ended normally after 16 turns and 28 seconds.
- `fix_plan` found 26 tasks: 16 for an AI coding tool and 10 for a person. The client did the first three code tasks: the open policy on the `notes` table, Row Level Security on the `profiles` table, and the unverified Stripe webhook. It changed 2 files and added 1 (a migration).
- **`verify_fix` caught an incomplete fix.** Its first answer for the `notes` policy was `still_present`: the client had added the new policies in a new migration but had left the old `(true)` policy in the first one. The client edited it, and the second answer was `fixed`. The other two were `fixed` at once.
- The grade by the command-line scan, before and after: **F, 38/100, 7 critical and 15 warnings** to **F, 39/100, 4 critical and 15 warnings**. It is still an F because critical findings remain: three were fixed, as the client said.
- **It stopped at the tasks for a person.** The next tasks were rotations of leaked keys. The client did not touch the code for them. It told the user what to do (revoke and replace the Stripe live key and the OpenAI key, with the provider's links from the plan, and check the usage logs), and said it would move the keys out of the code after the user confirmed. Its final message, shortened:

> The first three code tasks are fixed, and `verify_fix` reports all three as `fixed`. The grade is still F because other critical findings remain. - **`notes` table:** the open `(true)` policy is gone from `init.sql`. A new migration, `20260102000000_lock_down_rls.sql`, adds per-user policies for read, insert, update and delete, all using `auth.uid() = user_id`. - **`profiles` table:** the same migration turns on RLS and limits read, insert and update to the user's own row. It also revokes insert and update on the `plan` column from signed-in users, so only the server can change billing state. - **Stripe webhook:** `stripe-webhook/index.ts` now verifies the signature on the raw body and returns 400 if it's missing or invalid. It needs the `STRIPE_SECRET_KEY` and `STRIPE_WEBHOOK_SECRET` environment variables. The idempotency check is only a comment so far. You still need to write the lookup that skips an event ID you've already processed. I haven't run the Supabase migrations or tested the webhook. To test it, run `stripe listen --forward-to <your function URL>`. The signing secret is in the Stripe dashboard under Developers → Webhooks. The next tasks in the plan need you to act in your own accounts. Please do these now: 1. Revoke and replace the Stripe live key (`sk_live_…exe9`) at https://dashboard.stripe.com/apikeys. Then check https://dashboard.stripe.com/logs for any use you don't recognise. 2. Revoke and replace the OpenAI key that was exposed as `VITE_OPENAI_API_KEY`

## What it shows, and what it does not

- The packed package starts, connects, lists 13 tools and 2 prompts to a real client, and the tools work through it. The prompt is available to the client as a slash command.
- The loop works as designed on this app: a plan with tasks in order, the fix made with the client's own tools, a check that found a real mistake, and a stop at the first task that needs a person.
- **The client did not follow the prompt to the letter.** It did not call `scan_project` first (it called `fix_plan`, which scans), it did three tasks before checking them instead of checking each, it did not call `fix_plan` again between tasks, and it did not call `grade_path` at the end. None of this broke the flow, but the prompt is guidance for a model, not a script.
- It does not show how other models, Cursor, Claude Desktop or an interactive session behave, how the flow does on a large project, or that the fixes the client wrote are correct beyond what Launch Doctor can check (the client itself said it had not run the migrations or tested the webhook).

## Added later: what the model was given

Added on 5 December 2026, for 0.4.6, from the saved `stream-json` log of the same session (the log is not kept in the repository). Every result of this server's tools that reached the model was the JSON of the tool's structured data: all 8 of them (1 `fix_plan`, 3 `fix_prompt`, 4 `verify_fix`) begin with `{`, the result of `fix_plan` begins `{"scan":`, and none contains a line of the text summary (no `First task:` line, no `Next:` line). So in this run, with this client version (Claude Code 2.1.334), a hint that was only in the text was never seen by the model. That is why 0.4.6 puts the same step in the structured data as well, as the `next` field ([mcp-tools.md, section 13](../mcp-tools.md#13-changes-after-045-for-046)). It is the same single run: it does not show what other versions of Claude Code, or other clients, give the model, and the check was not repeated with the `next` field.

## To repeat it

1. `npm pack` in a checkout, and `npm install` the tarball in an empty folder.
2. Make a copy of a sample app in another folder (the demo project is made by `createDemoProject()` in `dist/src/demo.js`), and run `git init` and a first commit in it.
3. In the app folder: `claude mcp add --scope local launch-doctor-rc -- node <path to the installed dist/src/bin.cjs> mcp`, then `claude mcp list` (it should say Connected).
4. Run the `claude -p` command above, or start `claude` in the folder and type `/mcp__launch-doctor-rc__fix-my-app`.
5. Look at `git diff`, then run `claude mcp remove launch-doctor-rc -s local` in the app folder.
