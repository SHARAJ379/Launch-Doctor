# Security Policy

## Reporting a vulnerability

Please **do not** open a public issue for security problems.

Report them privately through GitHub's private vulnerability reporting:

1. Go to the [Security tab](https://github.com/SHARAJ379/Launch-Doctor/security) of this repository.
2. Click **Report a vulnerability**.
3. Describe the problem, how to reproduce it (a minimal project folder is ideal) and the impact you expect.

You should get a first reply within 7 days. Once the problem is confirmed, we'll agree on a fix and a disclosure date with you, and credit you in the release notes unless you'd rather stay anonymous.

## Supported versions

Launch Doctor is pre-1.0. Security fixes go into the latest release only.

| Version | Supported |
|---|---|
| Latest 0.x release | Yes |
| Older releases | No |

## What counts as a security bug

Launch Doctor reads projects that may not be yours or may not be trustworthy, so these count as security bugs:

- **Code execution while scanning.** Anything that makes Launch Doctor, or a tool it starts (such as `git`), run a program or code from the scanned folder. For example: a `.git/config` hook, a crafted file name, or a file that gets evaluated.
- **Leaking secrets.** A full API key, password or token printed to the terminal, `LAUNCH_FIXES.md`, `--json`, `--sarif`, the GitHub job summary or the baseline file. Keys must always be masked.
- **Unexpected network access.** Any request other than the ones listed below, or any of your code being sent anywhere. The expected network access is:
  - **Folder scan:** DNS lookups (NS and TXT records) for the email sending domain. `--offline` turns them off.
  - **`scan <url>`:** `GET` requests to the address you give, to the JavaScript files and source maps that page loads (which may be on another domain, such as a CDN), and to the Supabase project the page uses, with the public anon key found in the page. `--no-db` skips the Supabase requests.
  - **`--pr-comment` (and the GitHub Action):** calls to the GitHub API with the workflow's token, to read the pull request's changed files and post finding titles, explanations, fix prompts and file paths as comments.
  - **MCP server:** the same requests as the CLI, made by its `scan_project` and `scan_url` tools.

  `--demo` makes no network requests.
- **Writing outside the expected places.** Files written anywhere other than `LAUNCH_FIXES.md`, the `--out` / `--sarif` targets, `.launchdoctor-baseline.json`, the files created by `init` (with `init --hooks`: `.claude/settings.json`, `.cursor/hooks.json` and the git `pre-commit` hook, which are merged into rather than replaced), or the `GITHUB_STEP_SUMMARY` and `GITHUB_OUTPUT` files. This includes path traversal through crafted file names.
- **Denial of service.** A small, crafted project that makes a scan hang or use huge amounts of memory.

## Scanning a folder you don't trust

What Launch Doctor does to stay safe on a hostile project, and where the limits are.

- **Git settings.** A plain `git clone` never copies `.git/config` or `.git/info/attributes`, so a cloned repository can't change how git behaves. A project shipped together with its `.git` folder (a zip, a tarball, a copied folder) can, and some git settings run programs. Every git command Launch Doctor runs (in a plain scan, `--staged`, `--changed`, `--history`, `--config-from` and `init --hooks`) turns these off: `core.fsmonitor`, every filter driver the configuration defines (`clean`, `smudge`, `process`), textconv and external diff drivers (`diff.<driver>.textconv`, `diff.<driver>.command`, `diff.external`), the pager, signature checks (`log.showSignature`) and hooks. That holds wherever the attributes that select a driver come from (`.gitattributes`, `.git/info/attributes` or `core.attributesFile`). `--config-from` reads files from the ref with `git cat-file`, which applies no filters. If a driver's name can't be overridden safely, Launch Doctor doesn't run git in that folder at all, and every git command has a time limit. The one exception is `init --hooks`, which reads your `core.hooksPath` to know where to install the pre-commit hook (reading it runs nothing). A test runs every mode against a repository whose settings point at canary programs and fails if any of them runs.

These are **not** security bugs (please open a normal issue instead):

- Launch Doctor missing a problem in your app (a false negative), or flagging something that's fine (a false positive). Use the *False positive* or *Bug report* issue templates.
- Vulnerabilities in the apps Launch Doctor scans. Launch Doctor's job is to point those out, not to fix them.
