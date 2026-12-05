# Using Launch Doctor with AI coding tools

Part of the [Launch Doctor](../README.md) documentation.


Launch Doctor outputs `LAUNCH_FIXES.md` directly into your project root. Each entry includes the exact file and line number, an explanation of the risk, and a tailored prompt ready to paste into your AI assistant. It starts with one prompt for all the critical problems, and has a prompt for fixing everything in one go. `npx launch-doctor prompt <n> --copy` copies prompt n (the numbers in the report and in the file) to your clipboard.

## With Claude Code

```bash
! npx launch-doctor
Fix the issues in LAUNCH_FIXES.md one at a time, starting with the critical ones. Explain each change before making it.
```

## With Cursor, Windsurf, Lovable, or Bolt

1. Run `npx launch-doctor` in your integrated terminal.
2. Open `LAUNCH_FIXES.md`.
3. Copy one fix prompt into the chat window.
4. Review and accept the code edit.
5. Re-run `npx launch-doctor` to observe your score improve.

## Hooks and fast mode

An MCP tool only runs when the AI decides to call it. Hooks run every time, so problems are caught while the AI is still working on the file:

```bash
npx launch-doctor init --hooks
```

This sets up three things, merging into files you already have (it never replaces them, and a settings file that isn't valid JSON is left alone):

| Where | What it does |
|---|---|
| `.claude/settings.json` | A Claude Code `PostToolUse` hook. After Claude writes or edits a file, Launch Doctor checks that one file. If it finds a problem, Claude gets the problem and the fix prompt straight away (exit code 2), so it can fix it in the same turn. |
| `.cursor/hooks.json` | A Cursor `stop` hook. When the agent finishes, Launch Doctor checks the files changed since the last commit and, if it finds problems, sends them back to the agent as a follow-up message. (Cursor's `afterFileEdit` hook is not used: its documentation doesn't say that its output reaches the agent.) |
| `.git/hooks/pre-commit` (or wherever `core.hooksPath` points) | Checks the staged files before each commit. Only critical problems stop the commit; it prints nothing when all is well. Skip it once with `git commit --no-verify`. If the tool itself fails (for example npx can't reach npm), you see the error and the commit goes ahead. An existing shell hook keeps its content and the check is added at the top; a hook written in another language is left alone. |

The hooks run `npx --yes "launch-doctor@^X.Y.0"`, pinned to the minor version that wrote them (for example `launch-doctor@^0.4.0`), so a hook never silently starts running a newer minor or major release. npx uses your installed copy if it matches, and otherwise downloads it from npm the first time. To move them to a newer version, run `npx launch-doctor init --hooks --upgrade` with that version: it changes only the launch-doctor command in each hook, shows the lines before writing them, and leaves your other hooks alone. Hooks installed without a version are reported, not rewritten. Everything else stays local.

**`--changed` and `--staged`** are the fast mode the hooks use. You can run them yourself too:

```bash
npx launch-doctor --changed       # edited, staged and new files since the last commit
npx launch-doctor --staged --ci   # what the next commit will contain; exit code 1 on critical problems
```

The whole project is still read, so checks that look across files (is there a middleware, does this route check who is calling) keep working. Then only findings *in the changed files* are reported. The email DNS lookups are skipped, `LAUNCH_FIXES.md` is not written (unless you pass `--out`), and the report says that it covers only some files. The grade is for those files, not for the project. `--changed` and `--staged` can't be combined with `--update-baseline`, `--pr-comment` or `--history`.

**What fast mode can miss compared with a full scan:**
- Problems with no single file: no error tracking, no privacy policy, no rate limiting, a missing `.env` entry in `.gitignore`, and the "check yourself" list.
- Problems that appear in a file you didn't touch because of a change elsewhere. If you delete the middleware that protected your API routes, the routes are reported as unprotected only when they are in the changed set.
- The Claude Code hook checks one file at a time, so it won't mention an older problem in another file.
- `--staged` reads the files as they are on disk. If you staged only part of a file (`git add -p`), the unstaged part is checked too.
- Deleted files are not checked, and files git ignores are not reported.

Run a full `npx launch-doctor` before you launch, and keep `--ci` on pull requests (see [CI integration](ci.md)).

## MCP server

`launch-doctor mcp` starts a [Model Context Protocol](https://modelcontextprotocol.io) server, so your AI assistant can run the checkup itself, read the findings and fix them without you copying anything.

**Claude Code:**

```bash
claude mcp add launch-doctor -- npx -y "launch-doctor@^0.4.0" mcp
```

On native Windows (PowerShell or cmd, not WSL), Claude Code needs `cmd /c` to start `npx`, and the version is written without the `^`, which cmd drops:

```powershell
claude mcp add launch-doctor -- cmd /c npx -y launch-doctor@0.4 mcp
```

**Cursor** (`.cursor/mcp.json`) and other tools that use the same format:

```json
{
  "mcpServers": {
    "launch-doctor": { "command": "npx", "args": ["-y", "launch-doctor@^0.4.0", "mcp"] }
  }
}
```

`npx launch-doctor init --mcp` prints these for your folder and system.

Then ask: *"Run Launch Doctor on this project and fix the critical findings one at a time."*

| Tool | What it does |
|---|---|
| `scan_project` | Checks a folder (default: the one the server started in). Returns the Security and Launch readiness grades, the counts, a short list of findings (at most 25, critical first, each with an id, rule, file and line), coverage notes and the checklist titles. No fix prompts here: ask for them one at a time. Options: `path`, `only`, `skip`, `history`, `includeBaseline` (`offline` is accepted and ignored). |
| `explain_finding` | One finding by id (or number): why it matters, how to confirm it by hand, how to fix it, when it is a false alarm, and for a leaked key where to rotate it. Options: `id`, `path`. |
| `fix_prompt` | The fix prompt for one finding. Options: `id`, `path`. |
| `rescan` | Checks again after a fix: the files of the given finding ids, the given paths, or the files changed since the last commit, and says which ids are fixed. Options: `ids`, `paths`, `path`. |
| `grade_history` | The grades saved with `--record`, newest first. Options: `path`. |
| `scan_url` | Checks a deployed site from the outside, like `launch-doctor scan <url>`. The only tool that uses the network. Options: `url`, `skipDatabase`. |
| `list_checks` | Lists the categories and every finding id, for `only`, `skip` and `.launchdoctorignore`. |

The tools only read, and only inside the folder the server started in (a `path` outside it is refused, and so is a link inside it that leads outside it): nothing is written to your project. They never make DNS lookups, so when the CLI's email DNS check finds a problem, the CLI lists one more finding than the MCP tools and its numbers after that one differ; the ids are the same. Secret values are never returned, only the file, the line and a masked hint such as `sk_live_…exe9`. Every result has a short text summary, capped at 12,000 characters, and the same information as structured data for clients that use it. A typical loop: `scan_project`, then for the top finding `fix_prompt`, apply it, and `rescan` with its id. The server speaks MCP over stdio (protocol versions 2024-11-05 to 2025-11-25) and has no dependencies.
