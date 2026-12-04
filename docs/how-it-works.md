# How Launch Doctor works

Part of the [Launch Doctor](../README.md) documentation.


Launch Doctor operates across two integrated workflows: an automated internal analysis pipeline that inspects your repository, and a developer-in-the-loop remediation lifecycle designed to pair with AI coding assistants.

## 1. Internal analysis pipeline

The following diagram outlines the multi-stage static analysis pipeline executed on every scan:

```mermaid
flowchart TD
    Start["User / CI triggers: launch-doctor"] --> ParseArgs["1. Argument & Option Parsing"]
    ParseArgs --> LoadContext["2. Project Ingestion & File Discovery"]
    LoadContext --> DetectStack["3. Technology Stack & Environment Detection"]
    DetectStack --> ChecksSuite
    
    subgraph ChecksSuite["4. Evaluation across 9 Check Modules"]
        direction TB
        C1["Secrets & Keys Scan"]
        C2["Database Security & RLS"]
        C2b["Access Control & Ownership"]
        C3["Payment Webhooks & Verification"]
        C4["AI Endpoints & Cost Controls"]
        C5["Email DNS & Configuration"]
        C6["Error Boundaries & Monitoring"]
        C7["Legal & Compliance Pages"]
        C8["First Impressions & Defaults"]
        C_Hist["Optional: Git History Commit Walk"]
    end
    
    ChecksSuite --> FilterIgnore["5. Suppression & Baseline Filtering"]
    FilterIgnore --> ScoringEngine["6. Scoring & Grading Engine"]
    ScoringEngine --> OutputDispatch
    
    subgraph OutputDispatch["7. Multi-Target Outputs"]
        direction TB
        Out1["Terminal Dashboard Output"]
        Out2["LAUNCH_FIXES.md Prompt Catalog"]
        Out3["JSON / SARIF 2.1.0 Reports"]
        Out4["GitHub Actions Step Summary"]
    end
    
    OutputDispatch --> ExitEval["8. Exit Code Evaluation (0, 1, or 2)"]
```

### Pipeline stages in detail

1. **Argument parsing and validation (`src/cli.ts`):**
   Evaluates CLI flags, path arguments, targeted categories (`--only`, `--skip`), severity thresholds (`--fail-on`), output destinations (`--out`, `--sarif`), and runtime modifiers (`--ci`, `--offline`, `--history`, `--demo`).
2. **Project ingestion and tree traversal (`src/project.ts`):**
   Walks the project root, automatically skipping `node_modules`, build artifacts (`dist`, `build`, `.next`), binary formats, and hidden folders (except `.github`). Ingests package manifests (`package.json`, `requirements.txt`, `pyproject.toml`), git status, and `.launchdoctorignore` patterns. Limits: files over 1 MB are skipped, at most 20,000 files are read, and reading stops after 128 MB of text in total; the report says when either limit is hit (`truncated` and `byteLimitReached` in `--json`).
3. **Stack and environment detection (`src/detect.ts`, `src/comments.ts`):**
   Identifies frameworks (Next.js, Vite, React, Vue, Express, FastAPI, Flask, Django), server routes, database configurations (Supabase, Firebase, Prisma), payment gateways (Stripe, Razorpay), error trackers (Sentry, PostHog), and email services. Prepares a comment-stripped view of source files so commented-out code is not mistaken for active protection.
4. **Multi-category check execution (`src/checks/`):**
   Runs audits across all 9 categories. If `--history` is enabled, an incremental git commit walker inspects the last `n` commits (default 500) for secrets that were removed from HEAD but remain exposed in commit history.
5. **Suppression and baseline matching (`src/baseline.ts`):**
   Applies inline `launch-doctor-ignore <id>` comments and `.launchdoctorignore` path or id rules. If `.launchdoctor-baseline.json` is present and baseline mode is active, matches existing findings by ID, relative file path, and line content fingerprint.
6. **Scoring and grading engine (`src/grade.ts`):**
   Calculates category and overall scores from weighted deductions. Strict scoring ceilings ensure that any critical finding caps both the category score and the overall score at 39 (grade F).
7. **Multi-target reporting and artifact generation (`src/report.ts`, `src/fixes.ts`, `src/sarif.ts`, `src/summary.ts`):**
   Renders the CLI terminal dashboard, generates `LAUNCH_FIXES.md` with copy-paste prompts for AI models, outputs structured JSON or SARIF 2.1.0 files when requested, and populates GitHub Actions job summaries via `GITHUB_STEP_SUMMARY`.
8. **Process exit resolution (`src/cli.ts`):**
   Returns exit code 0 whenever the scan finishes (with `--ci`, only when nothing is at or above `--fail-on`), code 1 for CI gate failures, and code 2 for invalid arguments or unexpected runtime errors.

---

## 2. Developer and AI remediation lifecycle

Launch Doctor is built to fit directly into your daily development cycle, especially when pairing with AI assistants:

```mermaid
flowchart LR
    Dev["1. Local Development (AI / Human)"] --> Scan["2. Run npx launch-doctor"]
    Scan --> Check{"Grade & Findings?"}
    Check -- "Issues Found (Grade < A)" --> ReadFixes["3. Open LAUNCH_FIXES.md"]
    ReadFixes --> PastePrompt["4. Paste Prompts to AI Tool"]
    PastePrompt --> ReScan["5. Re-run Scan to Verify"]
    ReScan --> Check
    Check -- "Clean (Grade A or Baseline)" --> Commit["6. Commit & Push Code"]
    Commit --> CI["7. CI/CD PR Gate (--ci)"]
    CI --> Deploy["8. Deploy (and check the manual checklist)"]
```

1. **Pre-flight scan:** Before shipping changes or merging a branch, run `npx launch-doctor` in your workspace.
2. **Review findings:** Check your letter grade (A-F), category breakdown, and critical blockers in the terminal.
3. **Copy prompts to AI tools:** Open `LAUNCH_FIXES.md`. Copy the prompt for one problem (or run `npx launch-doctor prompt <n> --copy`), the prompt for all critical problems at the top, or the prompt for everything and paste it into Claude Code, Cursor, Windsurf, Lovable, or Bolt.
4. **Verify remediation:** Re-run `npx launch-doctor` to verify the fixes and watch your grade increase.
5. **Establish baseline for legacy debt:** If you are adopting Launch Doctor on an existing project, run `npx launch-doctor --update-baseline` so CI only reports new issues.
6. **Automate CI gating:** Add `npx launch-doctor --ci` to your pull request workflow to catch regressions before they merge.
