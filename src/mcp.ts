import { realpathSync } from 'node:fs';
import { isAbsolute, relative } from 'node:path';
import { createInterface } from 'node:readline';
import type { Readable, Writable } from 'node:stream';
import { shortWhere } from './checks/common.js';
import {
  CoreError,
  coverageNotes,
  findFinding,
  findingDetails,
  gradeHistory,
  normalizeRelative,
  projectRoot,
  promptNumber,
  rescan,
  scan,
} from './core.js';
import { orderedFindings } from './fixes.js';
import { describeEntry } from './grades.js';
import { CHECKS } from './index.js';
import { runLiveScan } from './live.js';
import { nestedReposNote } from './report.js';
import { stripControl } from './sanitize.js';
import type { Finding, Report } from './types.js';
import { plural } from './util.js';
import { version } from './version.js';

/**
 * A Model Context Protocol server over stdio, so AI coding tools (Claude Code, Cursor, ...)
 * can run Launch Doctor themselves. One JSON-RPC 2.0 message per line on stdin and stdout.
 * Nothing else may be written to stdout: it is the protocol channel.
 *
 * Every tool goes through the shared core (src/core.ts), like the CLI. The server only reads the project: it
 * writes nothing, and it makes no network request except for scan_url, with the address the caller gives.
 */

/** Protocol versions this server speaks, newest first. */
export const PROTOCOL_VERSIONS = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05'];
/** Offered when a client asks for a version this server doesn't know. */
const DEFAULT_PROTOCOL = '2025-06-18';
/** Findings listed in a scan result; the rest are counted. Each entry is one line, so this caps the size. */
export const MAX_LISTED = 25;
/** The most text one tool result may hold, so a big app can't flood the model's context. */
export const MAX_TEXT = 12_000;

interface RpcMessage {
  jsonrpc?: unknown;
  id?: string | number | null;
  method?: unknown;
  params?: unknown;
}

interface ToolResult {
  content: { type: 'text'; text: string }[];
  structuredContent?: Record<string, unknown>;
  isError?: boolean;
}

class RpcError extends Error {
  constructor(
    readonly code: number,
    message: string,
  ) {
    super(message);
  }
}

const UNKNOWN_METHOD = Symbol('unknown method');

const PATH_PROP = {
  type: 'string',
  description: 'Project folder inside the folder the server started in (the default). Paths outside it are refused.',
};
const ID_PROP = {
  type: 'string',
  description: 'A finding id from scan_project (8 letters and digits, like "3f9a1c2b"), or its number in that list.',
};
const READ_ONLY = { readOnlyHint: true, idempotentHint: true, openWorldHint: false };

/** The tools this server offers, with JSON Schemas for their arguments. */
export function mcpTools() {
  const categories = CHECKS.map((c) => c.id);
  return [
    {
      name: 'scan_project',
      title: 'Check a project before launch',
      description:
        'Runs Launch Doctor on a project folder: Security and Launch readiness grades, counts, and a short list of the problems (critical first), each with an id, the rule, file and line. ' +
        'Use explain_finding for what a finding means and fix_prompt for the change to make, then rescan. Only reads files, and makes no network requests.',
      inputSchema: {
        type: 'object',
        properties: {
          path: PATH_PROP,
          only: {
            type: 'array',
            items: { type: 'string', enum: categories },
            description: 'Check only these categories.',
          },
          skip: {
            type: 'array',
            items: { type: 'string', enum: categories },
            description: 'Leave out these categories.',
          },
          offline: {
            type: 'boolean',
            description: 'Accepted for compatibility: the server never makes network requests for a project scan.',
          },
          history: {
            type: 'boolean',
            description: 'Also look for API keys still in git history (local git only). Slower.',
          },
          includeBaseline: {
            type: 'boolean',
            description: 'Also list findings accepted in .launchdoctor-baseline.json.',
          },
        },
        additionalProperties: false,
      },
      annotations: READ_ONLY,
    },
    {
      name: 'explain_finding',
      title: 'Explain one finding',
      description:
        'What one finding means: why it matters (what an attacker or a surprise bill looks like), how to confirm it by hand, how to fix it, and when it is a false alarm. Secret values are never included.',
      inputSchema: {
        type: 'object',
        properties: { id: ID_PROP, path: PATH_PROP },
        required: ['id'],
        additionalProperties: false,
      },
      annotations: READ_ONLY,
    },
    {
      name: 'fix_prompt',
      title: 'Get the fix prompt for one finding',
      description:
        'The step-by-step fix for one finding, written as instructions for an AI coding assistant. Apply it, then call rescan.',
      inputSchema: {
        type: 'object',
        properties: { id: ID_PROP, path: PATH_PROP },
        required: ['id'],
        additionalProperties: false,
      },
      annotations: READ_ONLY,
    },
    {
      name: 'rescan',
      title: 'Check again after a fix',
      description:
        'Checks only some files again and says which of the given findings are gone: the files of the given finding ids, the given paths, or (with neither) the files changed since the last git commit. The whole project is still read so checks across files keep working.',
      inputSchema: {
        type: 'object',
        properties: {
          path: PATH_PROP,
          ids: { type: 'array', items: { type: 'string' }, description: 'Finding ids from scan_project.' },
          paths: { type: 'array', items: { type: 'string' }, description: 'Files inside the project, relative to it.' },
        },
        additionalProperties: false,
      },
      annotations: READ_ONLY,
    },
    {
      name: 'grade_history',
      title: 'Grade history',
      description:
        'The grades saved with "launch-doctor --record" (newest first): date, grade, score, counts and commit.',
      inputSchema: { type: 'object', properties: { path: PATH_PROP }, additionalProperties: false },
      annotations: READ_ONLY,
    },
    {
      name: 'scan_url',
      title: 'Check a deployed site',
      description:
        'Checks a live website from the outside, the way an attacker would: downloadable .env, .git and backup files, public source maps, API keys in the JavaScript, Supabase tables readable with the public key, and HTTPS and security headers. ' +
        'The only tool that uses the network: it sends ordinary GET requests to the address given, and only to public sites.',
      inputSchema: {
        type: 'object',
        properties: {
          url: { type: 'string', description: 'The site to check, for example https://myapp.com.' },
          skipDatabase: {
            type: 'boolean',
            description: "Don't test Supabase tables with the public key found in the page. Default false.",
          },
        },
        required: ['url'],
        additionalProperties: false,
      },
      annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: true },
    },
    {
      name: 'list_checks',
      title: 'List the checks',
      description:
        'Lists the categories and every finding and checklist id, for the only and skip options and for .launchdoctorignore.',
      inputSchema: { type: 'object', properties: {}, additionalProperties: false },
      annotations: READ_ONLY,
    },
  ];
}

// ---------- tool results ----------

/** Text for the model: control characters removed, and cut at MAX_TEXT with a note. */
export function capText(text: string, max = MAX_TEXT): string {
  const clean = stripControl(text);
  if (clean.length <= max) return clean;
  return `${clean.slice(0, max)}\n...(cut at ${max} characters; ask about one finding with explain_finding)`;
}

function result(text: string, data: Record<string, unknown>): ToolResult {
  return { content: [{ type: 'text', text: capText(text) }], structuredContent: data };
}

function toolError(message: string): ToolResult {
  return { content: [{ type: 'text', text: stripControl(message) }], isError: true };
}

/** One line per finding: no fix prompt and no long explanation, so the list stays small. */
function shortFinding(report: Report, f: Finding) {
  return {
    id: f.ref ?? '',
    number: promptNumber(report, f),
    rule: f.id,
    severity: f.severity,
    title: f.display?.title ?? f.title,
    ...(f.location?.file ? { file: f.location.file } : {}),
    ...(f.location?.line ? { line: f.location.line } : {}),
    ...(f.baseline ? { baseline: true } : {}),
  };
}

const NOT_ONLINE = 'This scan made no network requests (no email DNS lookups); scan_url checks the live site.';

/** A scan as a short summary (text) and data, with at most MAX_LISTED findings. */
export function scanResult(report: Report, includeBaseline = false, extra: string[] = []): ToolResult {
  const all = orderedFindings(report);
  const listed = all.filter((f) => includeBaseline || !f.baseline);
  const hiddenBaseline = all.length - listed.length;
  const shown = listed.slice(0, MAX_LISTED).map((f) => shortFinding(report, f));
  const notes = [...coverageNotes(report), ...(report.mode === 'live' ? [] : [NOT_ONLINE])];
  const grades = report.grades;
  const lines = [
    `Launch Doctor ${report.version}: ${report.projectName}. ${report.verdict}.`,
    grades
      ? `Security ${grades.security.grade ?? '-'}, Launch readiness ${grades.launch.grade ?? '-'} (overall ${report.grade}, ${report.score}/100).`
      : `Grade ${report.grade} (${report.score}/100).`,
    `${plural(report.counts.critical, 'critical problem')}, ${plural(report.counts.warning, 'warning')}, ${report.counts.manual} to check by hand.`,
    ...extra,
    '',
    ...(shown.length
      ? shown.map(
          (f) =>
            `${f.number}. [${f.severity}] ${f.title}${f.file ? ` (${shortWhere({ file: f.file, line: f.line })})` : ''} · id ${f.id} · rule ${f.rule}${f.baseline ? ' · in baseline' : ''}`,
        )
      : [
          hiddenBaseline
            ? `No new problems found. The grade still counts the ${plural(hiddenBaseline, 'known finding')} accepted in .launchdoctor-baseline.json (set includeBaseline to list them).`
            : 'No problems found.',
        ]),
    ...(listed.length > shown.length
      ? [`...and ${listed.length - shown.length} more (fix these first, then rescan).`]
      : []),
    '',
    'Coverage:',
    ...notes.map((n) => `- ${n}`),
    ...(report.nestedRepos?.length ? [`- ${nestedReposNote(report.nestedRepos)}`] : []),
    '',
    'Next: explain_finding or fix_prompt with an id, apply the fix, then rescan with that id.',
  ];
  return result(lines.join('\n'), {
    grade: report.grade,
    score: report.score,
    ...(grades ? { grades } : {}),
    verdict: report.verdict,
    projectName: report.projectName,
    counts: report.counts,
    findings: shown,
    listed: shown.length,
    total: listed.length,
    coverage: notes,
    manual: report.categories.flatMap((c) => c.manual.map((m) => ({ id: m.id, category: c.id, title: m.title }))),
  });
}

const isStringArray = (v: unknown): v is string[] => Array.isArray(v) && v.every((x) => typeof x === 'string');

/** Checks the arguments by hand (no schema library), so a bad call gets a message the model can act on. */
function badArgs(
  args: Record<string, unknown>,
  shape: Record<string, 'string' | 'boolean' | 'string[]'>,
): string | null {
  for (const key of Object.keys(args)) if (!(key in shape)) return `Unknown argument "${key}".`;
  for (const [key, type] of Object.entries(shape)) {
    const v = args[key];
    if (v === undefined) continue;
    const ok = type === 'string[]' ? isStringArray(v) : typeof v === type;
    if (!ok) return `"${key}" must be ${type === 'string[]' ? 'a list of strings' : `a ${type}`}.`;
  }
  return null;
}

/** The project folder for a call: the server's folder, or a folder inside it. Never outside. */
function rootFor(args: Record<string, unknown>, cwd: string): string {
  const base = projectRoot(cwd);
  const path = args.path as string | undefined;
  if (!path || path === '.') return base;
  const root = projectRoot(`${base}/${normalizeRelative(base, path)}`);
  // normalizeRelative compares the paths as text. A link inside the folder (a symlink, or a junction on Windows)
  // could still lead outside it, so the real paths are compared too.
  const rel = relative(realpathSync.native(base), realpathSync.native(root));
  if (rel.startsWith('..') || isAbsolute(rel)) throw new CoreError('usage', `${path} is outside the project folder`);
  return root;
}

/**
 * The last full scan of each folder, so explain_finding, fix_prompt and rescan can find an id without scanning again.
 * Only kept for this server process. An id or number that isn't in it gets a fresh scan; rescan doesn't change it, so
 * numbers keep meaning what the last scan_project said.
 */
const lastScans = new Map<string, Report>();

async function fullScan(root: string, args: Record<string, unknown> = {}): Promise<Report> {
  const report = await scan({
    root,
    offline: true,
    only: args.only as string[] | undefined,
    skip: args.skip as string[] | undefined,
    history: args.history === true,
  });
  if (!args.only && !args.skip) lastScans.set(root, report);
  return report;
}

/** A finding by id or number: from the last scan if it is there, otherwise from a fresh one. */
async function lookup(root: string, id: string): Promise<{ report: Report; finding: Finding }> {
  for (const report of [lastScans.get(root), undefined]) {
    const r = report ?? (await fullScan(root));
    const finding = findFinding(r, id);
    if (finding) return { report: r, finding };
    if (!report) break;
  }
  throw new CoreError('usage', `No finding with id ${id}. Run scan_project to get the current ids.`);
}

async function scanProject(args: Record<string, unknown>, cwd: string): Promise<ToolResult> {
  const problem = badArgs(args, {
    path: 'string',
    only: 'string[]',
    skip: 'string[]',
    offline: 'boolean',
    history: 'boolean',
    includeBaseline: 'boolean',
  });
  if (problem) return toolError(problem);
  const root = rootFor(args, cwd);
  const report = await fullScan(root, args);
  if (report.filesScanned === 0) return toolError(`No project files found in ${root}.`);
  return scanResult(report, args.includeBaseline === true);
}

async function explainFinding(args: Record<string, unknown>, cwd: string): Promise<ToolResult> {
  const problem = badArgs(args, { id: 'string', path: 'string' });
  if (problem) return toolError(problem);
  const { report, finding } = await lookup(rootFor(args, cwd), args.id as string);
  const d = findingDetails(report, finding);
  const e = d.explanation;
  const where = d.file ? shortWhere({ file: d.file, line: d.line }) : 'the whole project';
  const lines = [
    `${d.number}. ${d.title} [${d.severity}] · id ${d.ref} · rule ${d.rule}`,
    `Where: ${where}`,
    `This finding: ${d.why}`,
    ...(e
      ? [
          `Why it matters: ${e.whyItMatters}`,
          `How to confirm: ${e.howToConfirm}`,
          `How to fix: ${e.howToFix}`,
          `False alarm? ${e.falsePositiveHint}`,
        ]
      : []),
    ...(d.rotate ? [`Rotate the key first: ${d.rotate}`] : []),
    ...(d.usage ? [`Check whether someone used it: ${d.usage}`] : []),
    'The fix prompt for this finding: fix_prompt with this id.',
  ];
  return result(lines.join('\n'), { ...d });
}

async function fixPrompt(args: Record<string, unknown>, cwd: string): Promise<ToolResult> {
  const problem = badArgs(args, { id: 'string', path: 'string' });
  if (problem) return toolError(problem);
  const { report, finding } = await lookup(rootFor(args, cwd), args.id as string);
  const d = findingDetails(report, finding);
  return result(
    `Fix prompt ${d.number} (${d.title}, id ${d.ref}):\n\n${finding.fixPrompt}\n\nThen call rescan with ids ["${d.ref}"].`,
    {
      id: d.ref,
      number: d.number,
      rule: d.rule,
      title: d.title,
      fixPrompt: finding.fixPrompt,
    },
  );
}

async function rescanTool(args: Record<string, unknown>, cwd: string): Promise<ToolResult> {
  const problem = badArgs(args, { path: 'string', ids: 'string[]', paths: 'string[]' });
  if (problem) return toolError(problem);
  const root = rootFor(args, cwd);
  const ids = (args.ids as string[] | undefined) ?? [];
  // Numbers are positions in the last scan: turn them into ids first.
  const previous = lastScans.get(root) ?? (ids.length ? await fullScan(root) : undefined);
  const refs = ids.map((id) => (previous ? (findFinding(previous, id)?.ref ?? id) : id));
  const { report, files, fixed } = await rescan({
    root,
    offline: true,
    ...(refs.length ? { refs, previous } : {}),
    ...(args.paths ? { paths: args.paths as string[] } : {}),
  });
  const extra = [
    `Rescanned ${plural(files.length, 'file')}: ${files.slice(0, 10).join(', ')}${files.length > 10 ? ', ...' : ''}.`,
    ...(refs.length
      ? [
          `Fixed: ${fixed.length ? fixed.join(', ') : 'none of the given ids'}. Still there: ${refs.filter((r) => !fixed.includes(r)).join(', ') || 'none'}.`,
        ]
      : []),
  ];
  const out = scanResult(report, false, extra);
  out.structuredContent = { ...out.structuredContent, files, fixed };
  return out;
}

function gradesTool(args: Record<string, unknown>, cwd: string): ToolResult {
  const problem = badArgs(args, { path: 'string' });
  if (problem) return toolError(problem);
  const entries = gradeHistory(rootFor(args, cwd)).slice().reverse();
  const text = entries.length
    ? entries
        .slice(0, 20)
        .map((e) => `- ${describeEntry(e)}${e.commit ? ` (commit ${e.commit.slice(0, 7)})` : ''}`)
        .join('\n')
    : 'No grades recorded yet. Run "npx launch-doctor --record" to save one.';
  return result(text, { entries: entries.slice(0, 50) });
}

async function scanUrl(args: Record<string, unknown>): Promise<ToolResult> {
  const problem = badArgs(args, { url: 'string', skipDatabase: 'boolean' });
  if (problem) return toolError(problem);
  if (typeof args.url !== 'string' || !args.url.trim())
    return toolError('"url" is required, for example https://myapp.com.');
  // An AI tool decides what to scan here, and a prompt injection could aim it at your network, so only public
  // sites are allowed. The CLI (where you type the address yourself) also accepts your own dev server.
  const report = await runLiveScan(args.url, { skipDatabase: args.skipDatabase === true, allowPrivateTarget: false });
  return scanResult(report);
}

function listChecks(): ToolResult {
  const categories = CHECKS.map((c) => ({ id: c.id, name: c.name, ids: [...c.ids] }));
  const text = categories.map((c) => `${c.id} (${c.name}): ${c.ids.join(', ')}`).join('\n');
  return result(text, { categories });
}

/** Run one tool. Unknown tool names are a protocol error; bad arguments are a tool error the model can fix. */
export async function callTool(name: unknown, args: unknown, cwd = process.cwd()): Promise<ToolResult> {
  const a = args === undefined || args === null ? {} : args;
  if (typeof a !== 'object' || Array.isArray(a)) return toolError('Arguments must be an object.');
  const params = a as Record<string, unknown>;
  const tools: Record<string, () => Promise<ToolResult> | ToolResult> = {
    scan_project: () => scanProject(params, cwd),
    explain_finding: () => explainFinding(params, cwd),
    fix_prompt: () => fixPrompt(params, cwd),
    rescan: () => rescanTool(params, cwd),
    grade_history: () => gradesTool(params, cwd),
    scan_url: () => scanUrl(params),
    list_checks: () => listChecks(),
  };
  const run = typeof name === 'string' && Object.hasOwn(tools, name) ? tools[name] : undefined;
  if (!run) throw new RpcError(-32602, `Unknown tool: ${String(name)}`);
  try {
    return await run();
  } catch (err) {
    return toolError((err as Error).message);
  }
}

// ---------- JSON-RPC ----------

function negotiate(params: Record<string, unknown>) {
  const asked = params.protocolVersion;
  const protocolVersion = typeof asked === 'string' && PROTOCOL_VERSIONS.includes(asked) ? asked : DEFAULT_PROTOCOL;
  return {
    protocolVersion,
    capabilities: { tools: { listChanged: false } },
    serverInfo: { name: 'launch-doctor', title: 'Launch Doctor', version: version() },
    instructions:
      'Use scan_project before a launch or a big release to find leaked keys, open databases, unverified payment webhooks, unprotected AI endpoints and missing legal pages. ' +
      'It lists findings with ids. For each one (critical first): explain_finding if unsure, fix_prompt for the change, apply it, then rescan with that id. ' +
      'Use scan_url on the deployed site after deploying (the only tool that uses the network).',
  };
}

async function dispatch(method: string, params: Record<string, unknown>, cwd: string): Promise<unknown> {
  switch (method) {
    case 'initialize':
      return negotiate(params);
    case 'ping':
      return {};
    case 'tools/list':
      return { tools: mcpTools() };
    case 'tools/call':
      return callTool(params.name, params.arguments, cwd);
    default:
      return UNKNOWN_METHOD;
  }
}

const rpcError = (id: string | number | null, code: number, message: string) => ({
  jsonrpc: '2.0',
  id,
  error: { code, message },
});

async function handleOne(msg: unknown, cwd: string): Promise<object | null> {
  if (!msg || typeof msg !== 'object' || Array.isArray(msg)) return rpcError(null, -32600, 'Invalid Request');
  const { id, method, params } = msg as RpcMessage;
  // A message without an id is a notification (like notifications/initialized): never answered.
  const notification = id === undefined;
  const replyId = id ?? null;
  if (typeof method !== 'string') return notification ? null : rpcError(replyId, -32600, 'Invalid Request');
  if (params !== undefined && (typeof params !== 'object' || params === null)) {
    return notification ? null : rpcError(replyId, -32602, 'params must be an object');
  }
  try {
    const result = await dispatch(method, (params ?? {}) as Record<string, unknown>, cwd);
    if (notification) return null;
    if (result === UNKNOWN_METHOD) return rpcError(replyId, -32601, `Method not found: ${method}`);
    return { jsonrpc: '2.0', id: replyId, result };
  } catch (err) {
    if (notification) return null;
    if (err instanceof RpcError) return rpcError(replyId, err.code, err.message);
    return rpcError(replyId, -32603, `Internal error: ${(err as Error).message}`);
  }
}

/** Handle one parsed message (or a batch). Returns what to send back, or null for nothing. */
export async function handleMessage(msg: unknown, cwd = process.cwd()): Promise<object | null> {
  if (Array.isArray(msg)) {
    if (!msg.length) return rpcError(null, -32600, 'Invalid Request');
    const replies = (await Promise.all(msg.map((m) => handleOne(m, cwd)))).filter((r) => r !== null);
    return replies.length ? replies : null;
  }
  return handleOne(msg, cwd);
}

/** Serve MCP on stdin/stdout until stdin closes. */
export function runMcpServer(
  input: Readable = process.stdin,
  output: Writable = process.stdout,
  cwd = process.cwd(),
): Promise<void> {
  const send = (msg: object) => output.write(`${JSON.stringify(msg)}\n`);
  const lines = createInterface({ input, crlfDelay: Number.POSITIVE_INFINITY });
  const pending = new Set<Promise<void>>();
  lines.on('line', (line) => {
    if (!line.trim()) return;
    let msg: unknown;
    try {
      msg = JSON.parse(line);
    } catch {
      send(rpcError(null, -32700, 'Parse error'));
      return;
    }
    const job = handleMessage(msg, cwd).then((reply) => {
      if (reply) send(reply);
    });
    pending.add(job);
    void job.finally(() => pending.delete(job));
  });
  return new Promise((done) => {
    lines.on('close', () => {
      void Promise.allSettled([...pending]).then(() => done());
    });
  });
}
