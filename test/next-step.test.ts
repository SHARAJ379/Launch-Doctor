import assert from 'node:assert/strict';
import { test } from 'node:test';
import { checkArgs } from '../src/args.js';
import { type FixPlan, fixPlan, type Left, leftOf, type PlanTask, type TaskKind } from '../src/core.js';
import { resetLedgers } from '../src/ledger.js';
import { callTool, capStructured, capText, MAX_TEXT, mcpTools, NEXT_ROOM } from '../src/mcp.js';
import {
  closeText,
  describeCall,
  errorNext,
  type NextStep,
  nextFor,
  planNext,
  SAY_MAX,
  tidy,
  verifyNext,
} from '../src/next-step.js';
import type { VerifyResult, VerifyStatus } from '../src/verify.js';
import { makeProject } from './helpers.js';
import { reportFromFindings, syntheticReport } from './synthetic.js';

const KEY = `${'sk_'}${'live_'}Q7wZp2Lk9VtR4mXc8Bn3Hs6Jd`;
const text = (r: { content: { text: string }[] }) => r.content[0]!.text;
// biome-ignore lint/suspicious/noExplicitAny: the shape of each result is asserted by the test
type Data = Record<string, any>;
const data = (r: { structuredContent?: Record<string, unknown> }) => r.structuredContent as Data;
const lastLine = (r: { content: { text: string }[] }) => text(r).split('\n').at(-1)!;

const leaky = () =>
  makeProject({
    'package.json': '{"name":"next-app","dependencies":{"react":"^19","vite":"^7","stripe":"^18"}}',
    'src/pay.ts': `export const k = "${KEY}";\n`,
    'index.html': '<title>Vite + React</title>',
  });
/** A project whose first task is a change an AI tool can make, and whose key is not in the way. */
const plain = () =>
  makeProject({
    'package.json': '{"name":"plain-app","dependencies":{"react":"^19","vite":"^7"}}',
    'index.html': '<title>Vite + React</title>',
  });
const clean = () => makeProject({ 'package.json': '{"name":"clean-app"}' });

/** The step must be a real call: a tool this server offers, with arguments that tool accepts. */
function assertCallable(next: NextStep, where: string): void {
  if (!next.tool) return;
  const def = mcpTools().find((t) => t.name === next.tool);
  assert.ok(def, `${where}: ${next.tool} is a tool`);
  assert.equal(checkArgs(def.inputSchema, next.arguments ?? {}), null, `${where}: the arguments suit ${next.tool}`);
}

const verifyAnswer = (status: VerifyStatus, extra: Partial<VerifyResult> = {}): VerifyResult => ({
  status,
  was: { rule: 'default-title', severity: 'warning', title: 'A title' },
  newFindings: [],
  newFindingsOmitted: 0,
  otherNewFindings: 0,
  ran: { category: 'first-impressions', status: 'ran' },
  grade: { after: 'B' },
  ...extra,
});

/** A plan of tasks of the kinds given, in that order: task n has the id p000000n and the finding 0000000n. */
const template = fixPlan(
  reportFromFindings([{ category: 'first-impressions', id: 'default-title', file: 'index.html' }]),
).tasks[0] as PlanTask;
function planWith(kinds: TaskKind[]): FixPlan {
  const tasks = kinds.map((kind, i) => ({
    ...template,
    kind,
    order: i + 1,
    id: `p000000${i + 1}`,
    title: `Task number ${i + 1}`,
    steps: [`Do thing ${i + 1}.`],
    refs: [`0000000${i + 1}`],
    dependsOn: [],
  }));
  return {
    ...fixPlan(syntheticReport({})),
    tasks,
    codeTasks: kinds.filter((k) => k === 'code change').length,
    humanTasks: kinds.filter((k) => k === 'needs a human').length,
  };
}

test('a call is described the way a person would write it, and a long value is left to the arguments', () => {
  assert.equal(describeCall('fix_plan'), 'fix_plan');
  assert.equal(describeCall('fix_prompt', { id: '3f9a1c2b' }), 'fix_prompt with id "3f9a1c2b"');
  assert.equal(describeCall('fix_prompt', { id: 'x', path: 'apps/web' }), 'fix_prompt with id "x" and the same path');
  assert.equal(describeCall('grade_path', { path: 'p'.repeat(3000) }), 'grade_path with the same path');
  assert.equal(describeCall('x', { a: undefined }), 'x');
  assert.equal(describeCall('list_findings', { limit: 5 }), 'list_findings with limit 5');
  assert.equal(describeCall('x', { cursor: 'c'.repeat(100) }), `x with cursor "${'c'.repeat(100)}"`);
  assert.equal(describeCall('x', { cursor: 'c'.repeat(101) }), 'x with cursor (the full value is in next.arguments)');
});

test('planNext: a code change names the task and the tool; an empty plan goes on to the summary', () => {
  const code = fixPlan(
    reportFromFindings([{ category: 'first-impressions', id: 'default-title', file: 'index.html' }]),
  );
  const task = code.tasks[0]!;
  const next = planNext(code);
  assert.equal(next.task, task.id);
  assert.equal(next.tool, 'fix_prompt');
  assert.deepEqual(next.arguments, { id: task.refs[0] });
  assert.match(
    next.say,
    new RegExp(
      `^Do task ${task.id} \\(.+\\) now: call fix_prompt with id "${task.refs[0]}", make the change with your own tools`,
    ),
  );
  assert.match(
    next.say,
    /then call verify_fix for each id of this task \([0-9a-f]{8}\) before you start another task\.$/,
  );
  assert.deepEqual(planNext(code, 'apps/web').arguments, { id: task.refs[0], path: 'apps/web' });
  assert.match(planNext(code, 'apps/web').say, /fix_prompt with id "[0-9a-f]{8}" and the same path, make the change/);

  const none = planNext(planWith([]));
  assert.equal(none.tool, 'grade_path');
  assert.deepEqual(none.arguments, {});
  assert.equal(
    none.say,
    'There is nothing left to fix. Call grade_path, then tell the user the grade now, what you changed and what is left.',
  );
  assert.equal(none.task, undefined);
  assert.deepEqual(planNext(planWith([]), 'app').arguments, { path: 'app' });
  assert.match(
    planNext(planWith([]), 'app').say,
    /^There is nothing left to fix\. Call grade_path with the same path, then/,
  );
});

test('planNext: a task for a person stops the work, and the sentence says what to do once they confirm', () => {
  // A task for a person stays in the plan after they have done it (no scan can see a rotated key), so the sentence must
  // carry the work on: without it, a client that follows each Next step would stop at that task for ever.
  const one = planNext(planWith(['needs a human', 'code change']));
  assert.deepEqual([one.task, one.tool, one.arguments], ['p0000001', undefined, undefined]);
  assert.equal(
    one.say,
    'Task p0000001 (Task number 1) needs a person, not you: tell the user (Do thing 1.), and ask them to confirm; do not call it done. When they confirm, do task p0000002: call fix_prompt with id "00000002".',
  );

  const withPath = planNext(planWith(['needs a human', 'code change']), 'app');
  assert.match(
    withPath.say,
    /When they confirm, do task p0000002: call fix_prompt with id "00000002" and the same path\.$/,
  );

  // Two or three tasks for a person at the front: the first is named, the rest are counted, and the work goes on with the first code change.
  const two = planNext(planWith(['needs a human', 'needs a human', 'code change']));
  assert.match(two.say, /\(Do thing 1\.\) and the 1 other task for a person after it, and ask them to confirm;/);
  assert.match(two.say, /When they confirm, do task p0000003: call fix_prompt with id "00000003"\.$/);
  const three = planNext(planWith(['needs a human', 'needs a human', 'needs a human', 'code change', 'code change']));
  assert.match(three.say, /and the 2 other tasks for a person after it/);
  assert.match(three.say, /do task p0000004: call fix_prompt with id "00000004"\.$/);

  // Nothing but tasks for a person: nothing is left for an AI tool, so the summary comes after they confirm.
  const only = planNext(planWith(['needs a human', 'needs a human']));
  assert.equal(only.tool, undefined);
  assert.match(
    only.say,
    /and the 1 other task for a person after it, and ask them to confirm; do not call it done\. Then call grade_path for your summary\.$/,
  );
  assert.match(
    planNext(planWith(['needs a human']), 'app').say,
    /Then call grade_path with the same path for your summary\.$/,
  );

  // A code change behind the first task for a person is not the next step; the one after the people is.
  const behind = planNext(planWith(['needs a human', 'code change', 'needs a human']));
  assert.match(behind.say, /do task p0000002: /);
  assert.doesNotMatch(behind.say, /other task/);
});

test('planNext: text from the project never makes a sentence too long to keep its ending', () => {
  const long = (plan: FixPlan, path?: string) => {
    for (const t of plan.tasks) {
      t.title = `T${'x'.repeat(500)}`;
      t.steps = [`S${' y '.repeat(300)}`];
      t.refs = [...t.refs, 'abcdef01', 'abcdef02', 'abcdef03', 'abcdef04', 'abcdef05', 'abcdef06'];
      t.refsOmitted = 40;
    }
    return planNext(plan, path);
  };
  const room = SAY_MAX - 'That finding is fixed. '.length;
  for (const kinds of [
    ['code change'],
    ['needs a human', 'code change'],
    ['needs a human', 'needs a human', 'needs a human', 'code change'],
    ['needs a human', 'needs a human'],
  ] as TaskKind[][]) {
    for (const path of [undefined, 'p'.repeat(3000)]) {
      const next = long(planWith(kinds), path);
      assert.ok(next.say.length <= room, `${kinds.join(', ')}: ${next.say.length} characters`);
      assert.ok(!next.say.includes('\n'));
      assert.match(next.say, /\.$/, 'the ending is still there');
      assert.equal(tidy(next).say, next.say);
    }
  }
});

test('verifyNext: fixed moves on, not fixed goes back to the same finding, a fix that broke something goes to what it broke', () => {
  const plan = fixPlan(
    reportFromFindings([{ category: 'first-impressions', id: 'default-title', file: 'index.html' }]),
  );
  const task = plan.tasks[0]!;
  const ref = task.refs[0]!;

  const fixed = verifyNext(verifyAnswer('fixed'), ref, plan);
  assert.match(fixed.say, /^That finding is fixed\. Do task p[0-9a-f]{7} /);
  assert.deepEqual([fixed.task, fixed.tool], [task.id, 'fix_prompt']);
  const done = verifyNext(verifyAnswer('fixed'), ref, planWith([]));
  assert.equal(done.tool, 'grade_path');
  assert.match(done.say, /^That finding is fixed\. There is nothing left to fix\. Call grade_path, then tell the user/);
  const toPerson = verifyNext(verifyAnswer('fixed'), ref, planWith(['needs a human', 'code change']), 'app');
  assert.equal(toPerson.tool, undefined);
  assert.equal(toPerson.task, 'p0000001');
  assert.match(toPerson.say, /^That finding is fixed\. Task p0000001 \(Task number 1\) needs a person, not you: /);
  assert.match(toPerson.say, /do task p0000002: call fix_prompt with id "00000002" and the same path\.$/);

  const still = verifyNext(verifyAnswer('still_present', { now: { ref } }), ref, plan);
  assert.deepEqual([still.task, still.tool, still.arguments], [task.id, 'fix_prompt', { id: ref }]);
  assert.equal(
    still.say,
    `The finding is still there. Call fix_prompt with id "${ref}", change the code so the problem is gone, then call verify_fix with ref "${ref}" again.`,
  );

  const moved = verifyNext(
    verifyAnswer('moved', { now: { ref: 'abcdef12', file: 'b.ts', line: 3 } }),
    ref,
    plan,
    'app',
  );
  assert.deepEqual(moved.arguments, { id: 'abcdef12', path: 'app' });
  assert.equal(moved.task, undefined, 'the new id is not in the plan yet');
  assert.match(
    moved.say,
    /^The problem only moved, so it is not fixed\. Call fix_prompt with id "abcdef12" and the same path, change the code/,
  );

  const broke = verifyNext(
    verifyAnswer('fixed_but_new_findings', {
      newFindings: [{ id: '11111111', severity: 'critical', title: 'New' }],
      newFindingsOmitted: 2,
    }),
    ref,
    plan,
  );
  assert.deepEqual([broke.tool, broke.arguments], ['fix_prompt', { id: '11111111' }]);
  assert.match(
    broke.say,
    /^The finding is gone, but the change caused 3 new findings\. Call fix_prompt with id "11111111" and fix them, then call verify_fix with ref "11111111"\.$/,
  );
  const one = verifyNext(
    verifyAnswer('fixed_but_new_findings', { newFindings: [{ id: '22222222', severity: 'warning', title: 'New' }] }),
    ref,
    plan,
  );
  assert.match(one.say, /caused 1 new finding\. Call fix_prompt with id "22222222" and fix it, then/);
  const oddly = verifyNext(verifyAnswer('fixed_but_new_findings'), ref, planWith([]));
  assert.equal(oddly.tool, 'grade_path', 'with no new finding to name, the plan decides');

  const stuck = verifyNext(verifyAnswer('could_not_check', { reason: 'the file is over\n  1 MB' }), ref, plan);
  assert.equal(stuck.tool, undefined);
  assert.match(
    stuck.say,
    /^Do not count this finding as fixed: the check could not look at it \(the file is over 1 MB\)\. Tell the user why, and ask what to do\.$/,
  );
  for (const next of [fixed, done, toPerson, still, moved, broke, one, oddly, stuck]) {
    assertCallable(next, next.say.slice(0, 30));
    assert.ok(next.say.length <= SAY_MAX, next.say);
  }
});

test('nextFor: the step after each of the other tools, from its own result', () => {
  type Want = { tool?: string; arguments?: Record<string, unknown>; say?: RegExp };
  const cases: [string, Record<string, unknown>, Record<string, unknown>, Left | undefined, Want][] = [
    [
      'scan_project',
      {},
      { total: 3 },
      undefined,
      { tool: 'fix_plan', arguments: {}, say: /^Call fix_plan to get the tasks in order/ },
    ],
    [
      'scan_project',
      {},
      { total: 0 },
      undefined,
      { tool: 'coverage', say: /^No problems were listed\. Call coverage/ },
    ],
    [
      'explain_finding',
      { id: '1' },
      { ref: '3f9a1c2b' },
      undefined,
      {
        tool: 'fix_prompt',
        arguments: { id: '3f9a1c2b' },
        say: /^Call fix_prompt with id "3f9a1c2b" for the change to make; after you make it, call verify_fix with the same id\.$/,
      },
    ],
    [
      'fix_prompt',
      {},
      { id: '3f9a1c2b' },
      undefined,
      {
        tool: 'verify_fix',
        arguments: { ref: '3f9a1c2b' },
        say: /^Make this change with your own editing tools, then call verify_fix with ref "3f9a1c2b" to check it against the whole project\.$/,
      },
    ],
    [
      'rescan',
      { ids: ['3f9a1c2b'] },
      { fixed: [] },
      undefined,
      { tool: 'verify_fix', arguments: { ref: '3f9a1c2b' }, say: /^rescan only looked at some files\./ },
    ],
    [
      'rescan',
      { paths: ['a.ts'] },
      { fixed: ['aaaaaaaa'] },
      undefined,
      { tool: 'verify_fix', arguments: { ref: 'aaaaaaaa' } },
    ],
    [
      'rescan',
      { ids: ['1'] },
      { fixed: [] },
      undefined,
      { tool: 'fix_plan', say: /^rescan only looked at some files\. Call fix_plan/ },
    ],
    ['grade_history', {}, { entries: [{}] }, undefined, { tool: 'compare', arguments: { since: 'recorded' } }],
    [
      'grade_history',
      {},
      { entries: [] },
      undefined,
      {
        tool: 'scan_project',
        say: /^Nothing is recorded yet\. Tell the user that "npx launch-doctor --record" saves a grade/,
      },
    ],
    [
      'scan_url',
      { url: 'https://x.dev', skipDatabase: true },
      { total: 2 },
      undefined,
      { tool: 'scan_url', arguments: { url: 'https://x.dev', skipDatabase: true } },
    ],
    [
      'scan_url',
      { url: 'https://x.dev' },
      { total: 0 },
      undefined,
      { tool: undefined, say: /^The live site has no problems/ },
    ],
    ['list_checks', {}, {}, undefined, { tool: 'scan_project' }],
    [
      'list_findings',
      { severity: 'critical', limit: 5, refresh: true, cursor: 'OLD' },
      { nextCursor: 'NEW', total: 9 },
      undefined,
      {
        tool: 'list_findings',
        arguments: { severity: 'critical', limit: 5, cursor: 'NEW' },
        say: /^Call list_findings with severity "critical" and limit 5 and cursor "NEW" for the next page, or call fix_plan/,
      },
    ],
    ['list_findings', {}, { total: 4 }, undefined, { tool: 'fix_plan' }],
    ['list_findings', {}, { total: 0 }, undefined, { tool: 'coverage', say: /^No findings match\./ }],
    ['coverage', {}, {}, 'code', { tool: 'fix_plan', say: /^Tell the user what the scan could not check/ }],
    ['coverage', {}, {}, 'none', { tool: undefined, say: /checklist they must do by hand\. That ends this check\.$/ }],
    [
      'coverage',
      {},
      {},
      'person',
      { tool: undefined, say: /by hand, and that the tasks for a person are still open\. That ends this check\.$/ },
    ],
    ['grade_path', {}, {}, 'code', { tool: 'fix_plan', say: /^Code changes are still waiting: call fix_plan/ }],
    ['grade_path', {}, {}, 'person', { tool: 'coverage', say: /^Tell the user the grade and what holds it down/ }],
    ['grade_path', {}, {}, 'none', { tool: 'coverage' }],
    ['compare', { since: 'session' }, { status: 'compared' }, 'code', { tool: 'fix_plan' }],
    [
      'compare',
      { since: 'session' },
      { status: 'compared' },
      'none',
      { tool: undefined, say: /^Tell the user what changed and the grade now\./ },
    ],
    ['compare', { since: 'session' }, { status: 'compared' }, 'person', { tool: undefined }],
    [
      'compare',
      { since: 'session' },
      { status: 'nothing_to_compare' },
      'code',
      { tool: 'compare', arguments: { since: 'session' }, say: /^This scan is now the starting point\./ },
    ],
    [
      'compare',
      { since: 'recorded' },
      { status: 'nothing_recorded' },
      'code',
      { tool: 'compare', arguments: { since: 'session' }, say: /^Nothing is recorded for this project\./ },
    ],
    ['some_future_tool', {}, {}, undefined, { tool: 'scan_project' }],
  ];
  for (const [tool, params, result, left, want] of cases) {
    const label = `${tool} ${JSON.stringify(result)} ${left ?? ''}`;
    const next = nextFor(tool, params, result, left);
    assert.equal(next.tool, want.tool, label);
    if (want.arguments) assert.deepEqual(next.arguments, want.arguments, label);
    if (want.say) assert.match(next.say, want.say, label);
    assert.ok(next.say.length <= SAY_MAX && !next.say.includes('\n'), label);
    assert.equal(tidy(next).say, next.say, `${label}: the sentence is already tidy`);
    assertCallable(next, label);
  }
});

test('what is left for an AI tool is the first task of the plan', () => {
  assert.deepEqual(
    (['code change', 'needs a human'] as TaskKind[]).map((k) => leftOf(planWith([k, 'code change']))),
    ['code', 'person'],
  );
  assert.equal(leftOf(planWith([])), 'none');
  assert.equal(
    leftOf(planWith(['needs a human', 'code change'])),
    'person',
    'a code change behind a person is not left yet',
  );
});

test('the folder the caller used is carried into the next call, and the sentence says "the same path"', () => {
  for (const [tool, result, left] of [
    ['scan_project', { total: 2 }, undefined],
    ['explain_finding', { ref: '3f9a1c2b' }, undefined],
    ['fix_prompt', { id: '3f9a1c2b' }, undefined],
    ['grade_history', { entries: [{}] }, undefined],
    ['list_findings', { total: 2 }, undefined],
    ['coverage', {}, 'code'],
    ['grade_path', {}, 'code'],
    ['grade_path', {}, 'none'],
    ['compare', { status: 'compared' }, 'code'],
  ] as const) {
    const next = nextFor(tool, { path: 'apps/web' }, result, left);
    assert.equal(next.arguments?.path, 'apps/web', `${tool} ${left ?? ''}`);
    assert.match(next.say, /the same path/, `${tool} ${left ?? ''}`);
    assert.doesNotMatch(next.say, /apps\/web/, 'the folder itself is not repeated in the sentence');
    assertCallable(next, tool);
  }
  assert.deepEqual(
    nextFor('scan_project', { path: '.' }, { total: 1 }).arguments,
    {},
    'the default folder is not repeated',
  );
});

test('the steps never go round in a circle without work in between', () => {
  // With no code change left, follow the tool of every step from every tool that can end a flow: each chain ends.
  const plans: Record<Left, FixPlan> = {
    code: planWith(['code change']),
    person: planWith(['needs a human', 'code change']),
    none: planWith([]),
  };
  for (const left of ['person', 'none'] as const) {
    const from = (tool: string): NextStep => {
      switch (tool) {
        case 'fix_plan':
        case 'verify_fix':
          return planNext(plans[left]);
        default:
          return nextFor(tool, {}, { status: 'compared', total: 0 }, left);
      }
    };
    for (const start of [
      'fix_plan',
      'verify_fix',
      'grade_path',
      'coverage',
      'compare',
      'scan_project',
      'list_findings',
    ]) {
      const chain = [start];
      for (let next = from(start); next.tool && chain.length < 10; next = from(next.tool)) chain.push(next.tool);
      assert.ok(chain.length < 10, `${left}: ${chain.join(' > ')} does not end`);
      assert.ok(
        new Set(chain).size === chain.length,
        `${left}: ${chain.join(' > ')} goes through a tool twice with nothing changed`,
      );
    }
  }
});

test('the closing line: one line after a blank line, tidy, and never pushed out by a long text', () => {
  assert.equal(closeText('body\n\n', { say: 'Do this\n  now.   Then that.' }), 'body\n\nNext: Do this now. Then that.');
  const long = tidy({ say: 'x'.repeat(2000) });
  assert.equal(long.say.length, SAY_MAX);
  assert.ok(long.say.endsWith('...'));
  assert.equal(
    errorNext('list_findings').say,
    'Correct the call as the message above says, then call list_findings again. If you cannot, tell the user why.',
  );
  const body = capText('x'.repeat(50_000), MAX_TEXT - NEXT_ROOM);
  const closed = closeText(body, { say: 'y'.repeat(2000) });
  assert.ok(closed.length <= MAX_TEXT, `${closed.length} characters`);
  assert.match(closed.split('\n').at(-1)!, /^Next: y+\.\.\.$/);

  // With a maximum, a body that is too long is cut and the line is kept whole; a body that fits is not touched.
  const fitted = closeText('x'.repeat(20_000), { say: 'y'.repeat(470) }, MAX_TEXT);
  assert.equal(fitted.length, MAX_TEXT);
  assert.ok(fitted.endsWith(`x...\n\nNext: ${'y'.repeat(470)}`), 'the body is cut, the line is whole');
  assert.equal(closeText('body', { say: 's' }, 100), 'body\n\nNext: s');
  // The line takes 9 characters here ("\n\nNext: s"), so 21 are left for the body: 18 of it and "...".
  assert.equal(closeText('x'.repeat(50), { say: 's' }, 30), `${'x'.repeat(18)}...\n\nNext: s`);
});

test('every tool result ends with one Next line, and the same step is the last key of its data', async () => {
  resetLedgers();
  const dir = leaky();
  const scanned = await callTool('scan_project', {}, dir);
  const id = (data(scanned).findings as { id: string }[])[0]!.id;
  const calls: [string, Record<string, unknown>][] = [
    ['scan_project', {}],
    ['explain_finding', { id }],
    ['fix_prompt', { id }],
    ['rescan', { paths: ['src/pay.ts'] }],
    ['grade_history', {}],
    ['list_checks', {}],
    ['list_findings', { limit: 1 }],
    ['fix_plan', {}],
    ['coverage', {}],
    ['verify_fix', { ref: id }],
    ['grade_path', {}],
    ['compare', { since: 'session' }],
    ['compare', { since: 'recorded' }],
  ];
  assert.deepEqual(
    [...new Set(calls.map(([name]) => name))].sort(),
    mcpTools()
      .map((t) => t.name)
      .filter((name) => name !== 'scan_url')
      .sort(),
    'every tool but scan_url (it needs a network) is tried',
  );
  for (const [name, args] of calls) {
    const r = await callTool(name, args, dir);
    assert.notEqual(r.isError, true, `${name}: ${text(r)}`);
    const lines = text(r).split('\n');
    assert.equal(lines.filter((l) => l.startsWith('Next: ')).length, 1, `${name}: exactly one Next line`);
    assert.ok(lines.at(-1)!.startsWith('Next: '), `${name}: it is the last line`);
    const d = data(r);
    assert.equal(Object.keys(d).at(-1), 'next', `${name}: next is the last key of the data`);
    assert.equal(lines.at(-1), `Next: ${d.next.say}`, `${name}: the line and the data say the same`);
    assert.ok(d.next.say.length <= SAY_MAX && !d.next.say.includes('\n'), name);
    assertCallable(d.next, name);
    assert.ok(text(r).length <= MAX_TEXT, name);
  }
});

test('fix_plan and verify_fix name the task and the tool to call', async () => {
  resetLedgers();
  const dir = plain();
  const plan = await callTool('fix_plan', { limit: 30 }, dir);
  const d = data(plan);
  assert.equal(d.tasks[0].kind, 'code change', 'the first task is a change an AI tool can make');
  assert.equal(d.next.task, d.tasks[0].id);
  assert.equal(d.next.tool, 'fix_prompt');
  assert.deepEqual(d.next.arguments, { id: d.tasks[0].refs[0] });
  assert.ok(
    d.next.say.includes(d.tasks[0].id) && d.next.say.includes('fix_prompt') && d.next.say.includes('verify_fix'),
  );

  const later = data(await callTool('fix_plan', { offset: 3, limit: 2 }, dir));
  assert.deepEqual(later.next, d.next, 'the next step is the first task of the plan, whatever page was asked for');

  const answer = await callTool('verify_fix', { ref: d.next.arguments.id }, dir);
  assert.equal(data(answer).status, 'still_present', 'nothing was changed');
  assert.deepEqual(
    [data(answer).next.tool, data(answer).next.arguments.id, data(answer).next.task],
    ['fix_prompt', d.next.arguments.id, d.next.task],
  );
  assert.equal(lastLine(answer), `Next: ${data(answer).next.say}`);
});

test('following the Next step each time walks the loop, and a client that skips the fix is sent back to the same finding', async () => {
  resetLedgers();
  const dir = plain();
  let r = await callTool('scan_project', {}, dir);
  const seen = ['scan_project'];
  const follow = async (): Promise<NextStep> => {
    const next = data(r).next as NextStep;
    assert.ok(next.tool, `a tool to call after ${seen.at(-1)}`);
    seen.push(next.tool);
    r = await callTool(next.tool, next.arguments ?? {}, dir);
    assert.notEqual(r.isError, true, text(r));
    return next;
  };
  await follow();
  const planStep = data(r).next as NextStep;
  const target = (planStep.arguments as { id: string }).id;
  await follow();
  assert.equal(data(r).id, target, 'the fix prompt is for the first task');
  await follow();
  assert.deepEqual(seen, ['scan_project', 'fix_plan', 'fix_prompt', 'verify_fix']);
  assert.equal(data(r).status, 'still_present');
  assert.deepEqual(data(r).next.arguments, { id: target });
  await follow();
  assert.deepEqual(seen.slice(-2), ['verify_fix', 'fix_prompt']);
  assert.equal(data(r).id, target, 'back at the finding that was not fixed');
});

test('at a task for a person the plan stops, and says to go on with the code change that follows once they confirm', async () => {
  resetLedgers();
  const dir = leaky();
  const plan = data(await callTool('fix_plan', { limit: 2 }, dir));
  const [rotate, move] = plan.tasks;
  assert.equal(rotate.kind, 'needs a human');
  assert.equal(move.kind, 'code change');
  assert.deepEqual(move.dependsOn, [rotate.id]);
  assert.equal(plan.next.task, rotate.id);
  assert.equal(plan.next.tool, undefined, 'the step is for the user: there is no tool to call');
  assert.equal(plan.next.arguments, undefined);
  assert.match(plan.next.say, /needs a person, not you: tell the user \(Revoke the leaked Stripe live secret key/);
  assert.ok(
    plan.next.say.endsWith(`When they confirm, do task ${move.id}: call fix_prompt with id "${move.refs[0]}".`),
    plan.next.say,
  );
  // The call it ends with is one this server accepts, and it is for the change that comes after the person's task.
  const prompt = await callTool('fix_prompt', { id: move.refs[0] }, dir);
  assert.notEqual(prompt.isError, true, text(prompt));
  assert.equal(data(prompt).next.tool, 'verify_fix');
  // The key is in both tasks (a person rotates it, then it is moved out of the code); a step that calls fix_prompt is
  // about the code change, not about the task for the person.
  assert.deepEqual(move.refs, rotate.refs);
  const checked = data(await callTool('verify_fix', { ref: move.refs[0] }, dir));
  assert.equal(checked.status, 'still_present');
  assert.deepEqual([checked.next.task, checked.next.tool], [move.id, 'fix_prompt']);
});

test('a plan with nothing for an AI tool ends at the summary: grade_path, then coverage, then the user', async () => {
  resetLedgers();
  const dir = clean();
  const ctx = {
    scan: async () =>
      reportFromFindings([
        { category: 'first-impressions', id: 'mobile-placeholder-app-id', file: 'app.json' },
        { category: 'legal', id: 'no-privacy-policy' },
      ]),
  };
  const plan = data(await callTool('fix_plan', {}, dir, ctx));
  assert.deepEqual(
    plan.tasks.map((t: { kind: string }) => t.kind),
    ['needs a human', 'needs a human'],
  );
  assert.equal(plan.next.tool, undefined);
  assert.match(
    plan.next.say,
    /and the 1 other task for a person after it, and ask them to confirm; do not call it done\. Then call grade_path for your summary\.$/,
  );

  const grade = data(await callTool('grade_path', {}, dir, ctx));
  assert.deepEqual([grade.next.tool, grade.next.arguments], ['coverage', {}]);
  const coverage = await callTool('coverage', {}, dir, ctx);
  assert.equal(data(coverage).next.tool, undefined);
  assert.match(data(coverage).next.say, /the tasks for a person are still open\. That ends this check\.$/);
  const compare = data(await callTool('compare', { since: 'session' }, dir, ctx));
  assert.equal(compare.next.tool, undefined, 'a task for a person is not a reason to go back to the plan');
});

test('a clean project ends at coverage, and a plan with nothing in it at grade_path then coverage', async () => {
  resetLedgers();
  const dir = clean();
  const ctx = { scan: async () => syntheticReport({}) };
  const scanned = data(await callTool('scan_project', {}, dir, ctx));
  assert.equal(scanned.next.tool, 'coverage');
  const coverage = data(await callTool('coverage', {}, dir, ctx));
  assert.equal(coverage.next.tool, undefined, 'coverage does not lead back to fix_plan when there is nothing to plan');
  assert.match(coverage.next.say, /That ends this check\.$/);
  const plan = data(await callTool('fix_plan', {}, dir, ctx));
  assert.equal(plan.next.tool, 'grade_path');
  const grade = data(await callTool('grade_path', {}, dir, ctx));
  assert.equal(grade.next.tool, 'coverage');
});

test('when the data is too big to send, the text alone still ends with the Next line, inside the cap', async () => {
  resetLedgers();
  const dir = clean();
  const big = reportFromFindings(
    Array.from({ length: 30 }, () => ({ category: 'secrets', id: 'stripe-live-key', severity: 'critical' as const })),
  );
  for (const c of big.categories) for (const f of c.findings) f.title = 'T'.repeat(40_000);
  const r = await callTool('scan_project', {}, dir, { scan: async () => big });
  assert.notEqual(r.isError, true, text(r));
  assert.equal(r.structuredContent, undefined, 'the data was dropped for its size');
  assert.match(
    text(r),
    /The structured data was too large to send[^\n]*\)\n\nNext: Call fix_plan to get the tasks in order/,
  );
  assert.match(lastLine(r), /^Next: Call fix_plan to get the tasks in order/);
  assert.ok(text(r).length <= MAX_TEXT, `${text(r).length} characters`);

  // The worst case: a body at its cut, the note, and a sentence of the longest size still fit together.
  const body = capText('x'.repeat(50_000), MAX_TEXT - NEXT_ROOM);
  const tooBig = capStructured({
    content: [{ type: 'text', text: body }],
    structuredContent: { huge: 'z'.repeat(70_000) },
  });
  assert.equal(tooBig.structuredContent, undefined);
  assert.match(text(tooBig), /The structured data was too large to send/, 'the note is not cut off');
  const closed = closeText(text(tooBig), { say: 'y'.repeat(2000) }, MAX_TEXT);
  assert.ok(closed.length <= MAX_TEXT, `${closed.length} characters`);
  assert.match(closed, /The structured data was too large to send[^\n]*\)\n\nNext: y+\.\.\.$/);
});

test('an error result ends with the Next line too, and carries no data', async () => {
  const dir = leaky();
  for (const tool of mcpTools()) {
    const r = await callTool(tool.name, { nope: 1 }, dir);
    assert.equal(r.isError, true, tool.name);
    assert.equal(r.structuredContent, undefined, tool.name);
    assert.equal(
      lastLine(r),
      `Next: Correct the call as the message above says, then call ${tool.name} again. If you cannot, tell the user why.`,
      tool.name,
    );
    assert.match(text(r), /^Unknown argument "nope"\./, tool.name);
  }
  const notObject = await callTool('fix_plan', [], dir);
  assert.equal(
    lastLine(notObject),
    'Next: Correct the call as the message above says, then call fix_plan again. If you cannot, tell the user why.',
  );
  // A name that is not a tool of this server is never echoed into the line.
  const odd = await callTool('not_a_tool\u0007', [], dir);
  assert.equal(odd.isError, true);
  assert.equal(
    lastLine(odd),
    'Next: Correct the call as the message above says, then call the tool again. If you cannot, tell the user why.',
  );
  assert.ok(!text(odd).includes('not_a_tool'));
  const empty = await callTool('fix_plan', {}, makeProject({}));
  assert.match(text(empty), /^No project files found in .*\n\nNext: Correct the call/s);
  const refused = await callTool('scan_url', { url: 'http://127.0.0.1:9' }, dir);
  assert.equal(refused.isError, true);
  assert.equal(
    lastLine(refused),
    'Next: Correct the call as the message above says, then call scan_url again. If you cannot, tell the user why.',
  );
});

test('with 5,000 findings every result still ends with its Next line, inside the size limit and quickly', async () => {
  resetLedgers();
  const dir = makeProject({ 'package.json': '{"name":"x"}' });
  const per = { critical: 280, warning: 280 };
  const big = syntheticReport(
    Object.fromEntries(
      ['secrets', 'database', 'access', 'payments', 'costs', 'email', 'monitoring', 'legal', 'first-impressions'].map(
        (c) => [c, per],
      ),
    ),
  );
  const ctx = { scan: async () => big };
  const started = Date.now();
  const ref = big.categories[0]!.findings[0]!.ref!;
  for (const [name, args] of [
    ['scan_project', {}],
    ['list_findings', { limit: 50 }],
    ['fix_plan', { limit: 30 }],
    ['coverage', {}],
    ['grade_path', {}],
    ['compare', { since: 'session' }],
    ['verify_fix', { ref }],
  ] as const) {
    const r = await callTool(name, args, dir, ctx);
    assert.notEqual(r.isError, true, `${name}: ${text(r)}`);
    assert.ok(lastLine(r).startsWith('Next: '), name);
    assert.ok(text(r).length <= MAX_TEXT, `${name}: ${text(r).length} characters`);
    assert.equal(lastLine(r), `Next: ${data(r).next.say}`, name);
  }
  assert.ok(Date.now() - started < 5000, `took ${Date.now() - started} ms`);
});
