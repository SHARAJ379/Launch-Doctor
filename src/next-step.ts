import type { FixPlan } from './fix-plan.js';
import type { VerifyResult } from './verify.js';

/**
 * The one next step. Every MCP tool result ends with one plain line, "Next: ...", that says what to do next, and carries
 * the same step as a `next` field (the last key of its structured data), so a client that skips steps is steered back.
 * Both are needed: in the recorded run of the real-client check (Claude Code 2.1.334; see the note at the end of
 * docs/audits/2026-12-mcp-real-client-check.md) the model was given only the structured data of each result, never the
 * text summary. fix_plan and verify_fix give the richer step, with the task and the tool to call; the other tools give
 * a fixed step from the shape of their own result.
 * Pure functions: the same result always gives the same step. See docs/mcp-tools.md, section 13.
 *
 * The steps never lead round in a circle without work in between: a step for a person has no tool, and the steps at the
 * end of the flow (grade_path, then coverage) lead back to fix_plan only while there is a code change to make.
 */

export interface NextStep {
  /** One plain sentence: the one thing to do next. It is also the last line of the text of the result, after "Next: ". */
  say: string;
  /**
   * The tool that completes the step: call it once the work the sentence names (if any) is done. Absent when the step is
   * for a person (a task that needs one) or when nothing is left to do.
   */
  tool?: string;
  /** The arguments to call that tool with. */
  arguments?: Record<string, unknown>;
  /** The fix_plan task this step is about. */
  task?: string;
}

/** What is left for an AI coding tool: the first task of the plan decides. A task for a person stops the work. */
export type Left = 'code' | 'person' | 'none';

/** The longest sentence a step may have; the text of a result keeps room for it (NEXT_ROOM in src/mcp.ts). */
export const SAY_MAX = 480;
/** Room for the parts that come from the project in the sentences of planNext, so that the end of a sentence is never cut. */
const TITLE_MAX = 70;
const STEP_MAX = 120;

const isRef = (s: unknown): s is string => typeof s === 'string' && /^[0-9a-f]{8}$/.test(s);

/** One line, cut: the text of a finding or a task never breaks the line or makes it long. */
const oneLine = (text: string, max: number): string => {
  const flat = text.split(/\s+/).filter(Boolean).join(' ');
  return flat.length > max ? `${flat.slice(0, max - 3)}...` : flat;
};

/** The longest value written out in a sentence. A longer one is left to the arguments of the step: a cut value is never shown. */
const VALUE_MAX = 100;

/**
 * A call as a person writes it: fix_prompt with id "3f9a1c2b" and the same path. The folder the caller used is not
 * repeated (it could be long, and the caller knows it); the arguments of the step have it.
 */
export function describeCall(tool: string, args: Record<string, unknown> = {}): string {
  const parts = Object.entries(args)
    .filter(([, value]) => value !== undefined)
    .map(([key, value]) => {
      if (key === 'path') return 'the same path';
      if (typeof value === 'string' && value.length > VALUE_MAX) return `${key} (the full value is in next.arguments)`;
      return `${key} ${JSON.stringify(value)}`;
    });
  return parts.length ? `${tool} with ${parts.join(' and ')}` : tool;
}

/** The step with its sentence on one line and cut, so the text and the data of a result show the same sentence. */
export function tidy(next: NextStep): NextStep {
  return { ...next, say: oneLine(next.say, SAY_MAX) };
}

export function isNextStep(value: unknown): value is NextStep {
  return typeof value === 'object' && value !== null && typeof (value as NextStep).say === 'string';
}

/**
 * The text of a result with the line "Next: ..." as its last line. When the whole would be longer than `max`, the body
 * is cut, never the line.
 */
export function closeText(text: string, next: NextStep, max = Number.POSITIVE_INFINITY): string {
  const line = `\n\nNext: ${tidy(next).say}`;
  const body = text.trimEnd();
  const room = max - line.length;
  return body.length <= room ? `${body}${line}` : `${body.slice(0, Math.max(0, room - 3))}...${line}`;
}

/** What an error result tells the caller to do: correct the call as its message says, or tell the user why it cannot. */
export function errorNext(tool: string): NextStep {
  return {
    say: `Correct the call as the message above says, then call ${tool} again. If you cannot, tell the user why.`,
  };
}

/** The path argument to carry over to the next call, when the caller used one. */
const pathOf = (params: Record<string, unknown>): string | undefined =>
  typeof params.path === 'string' && params.path !== '' && params.path !== '.' ? params.path : undefined;

const withPath = (path: string | undefined, args: Record<string, unknown> = {}): Record<string, unknown> =>
  path ? { ...args, path } : args;

export function leftOf(plan: FixPlan): Left {
  const first = plan.tasks[0];
  return !first ? 'none' : first.kind === 'code change' ? 'code' : 'person';
}

/**
 * The next step of a fix plan: its first task. A change for an AI coding tool is made and then checked. A task for a
 * person stops the work: the client tells the user and asks them to confirm, and the sentence says what to do once
 * they have (the first code change after the tasks for a person), because a task for a person is still in the plan
 * after they have done it: no scan can see that a key was rotated.
 */
export function planNext(plan: FixPlan, path?: string): NextStep {
  const first = plan.tasks[0];
  if (!first) {
    const args = withPath(path);
    return {
      tool: 'grade_path',
      arguments: args,
      say: `There is nothing left to fix. Call ${describeCall('grade_path', args)}, then tell the user the grade now, what you changed and what is left.`,
    };
  }
  const title = oneLine(first.title, TITLE_MAX);
  if (first.kind === 'needs a human') {
    const firstOther = plan.tasks.findIndex((t) => t.kind !== 'needs a human');
    const people = firstOther === -1 ? plan.tasks.length : firstOther;
    const after = firstOther === -1 ? undefined : plan.tasks[firstOther];
    const afterRef = after?.refs.find(isRef);
    const more = people > 1 ? ` and the ${people - 1} other task${people > 2 ? 's' : ''} for a person after it` : '';
    const then =
      after && afterRef
        ? `When they confirm, do task ${after.id}: call ${describeCall('fix_prompt', withPath(path, { id: afterRef }))}.`
        : `Then call ${describeCall('grade_path', withPath(path))} for your summary.`;
    const step = oneLine(first.steps[0] ?? first.title, STEP_MAX);
    return {
      task: first.id,
      say: `Task ${first.id} (${title}) needs a person, not you: tell the user (${step})${more}, and ask them to confirm; do not call it done. ${then}`,
    };
  }
  const args = withPath(path, { id: first.refs.find(isRef) ?? first.refs[0] ?? '' });
  const ids = first.refs.slice(0, 5).join(', ') + (first.refs.length > 5 || first.refsOmitted ? ', ...' : '');
  return {
    task: first.id,
    tool: 'fix_prompt',
    arguments: args,
    say: `Do task ${first.id} (${title}) now: call ${describeCall('fix_prompt', args)}, make the change with your own tools, then call verify_fix for each id of this task (${ids}) before you start another task.`,
  };
}

/** The next step after a verify_fix answer: fix it again, fix what the fix broke, move on, or stop and ask. */
export function verifyNext(v: VerifyResult, ref: string, plan: FixPlan, path?: string): NextStep {
  // One finding can be in two tasks (a leaked key is rotated by a person and then moved out of the code): the step
  // calls fix_prompt, so it is about the code change.
  const taskOf = (id: string) =>
    (
      plan.tasks.find((t) => t.kind === 'code change' && t.refs.includes(id)) ??
      plan.tasks.find((t) => t.refs.includes(id))
    )?.id;
  switch (v.status) {
    case 'fixed': {
      const next = planNext(plan, path);
      return { ...next, say: `That finding is fixed. ${next.say}` };
    }
    case 'still_present':
    case 'moved': {
      const id = v.now?.ref || ref;
      const task = taskOf(id);
      const fix = describeCall('fix_prompt', withPath(path, { id }));
      const again = describeCall('verify_fix', withPath(path, { ref: id }));
      return {
        ...(task ? { task } : {}),
        tool: 'fix_prompt',
        arguments: withPath(path, { id }),
        say: `${v.status === 'moved' ? 'The problem only moved, so it is not fixed.' : 'The finding is still there.'} Call ${fix}, change the code so the problem is gone, then call ${again} again.`,
      };
    }
    case 'fixed_but_new_findings': {
      const first = v.newFindings[0];
      if (!first) return planNext(plan, path);
      const task = taskOf(first.id);
      const args = withPath(path, { id: first.id });
      const count = v.newFindings.length + v.newFindingsOmitted;
      return {
        ...(task ? { task } : {}),
        tool: 'fix_prompt',
        arguments: args,
        say: `The finding is gone, but the change caused ${count} new finding${count === 1 ? '' : 's'}. Call ${describeCall('fix_prompt', args)} and fix ${count === 1 ? 'it' : 'them'}, then call ${describeCall('verify_fix', withPath(path, { ref: first.id }))}.`,
      };
    }
    default:
      return {
        say: `Do not count this finding as fixed: the check could not look at it (${oneLine(v.reason ?? 'no reason was given', 160)}). Tell the user why, and ask what to do.`,
      };
  }
}

const number = (value: unknown): number => (typeof value === 'number' ? value : 0);

interface Call {
  tool: string;
  arguments: Record<string, unknown>;
  /** The call as a person writes it. */
  text: string;
}

/**
 * The next step for every tool except fix_plan and verify_fix, from its arguments and its own structured result.
 * `left` is what is left for an AI coding tool, for the three tools that end the flow (coverage, grade_path, compare):
 * only a code change to make leads back to fix_plan; otherwise the step is to tell the user, so the steps never go round.
 */
export function nextFor(
  tool: string,
  params: Record<string, unknown>,
  data: Record<string, unknown>,
  left: Left = 'none',
): NextStep {
  const path = pathOf(params);
  const call = (name: string, args: Record<string, unknown> = {}): Call => {
    const full = withPath(path, args);
    return { tool: name, arguments: full, text: describeCall(name, full) };
  };
  const to = (c: Call, say: string): NextStep => ({ tool: c.tool, arguments: c.arguments, say });
  switch (tool) {
    case 'scan_project': {
      if (number(data.total) > 0) {
        const c = call('fix_plan');
        return to(c, `Call ${c.text} to get the tasks in order, each marked as work for you or for a person.`);
      }
      const c = call('coverage');
      return to(c, `No problems were listed. Call ${c.text} to see what this scan could not check.`);
    }
    case 'explain_finding': {
      const c = call('fix_prompt', { id: data.ref });
      return to(c, `Call ${c.text} for the change to make; after you make it, call verify_fix with the same id.`);
    }
    case 'fix_prompt': {
      const c = call('verify_fix', { ref: data.id });
      return to(
        c,
        `Make this change with your own editing tools, then call ${c.text} to check it against the whole project.`,
      );
    }
    case 'rescan': {
      const fixed = Array.isArray(data.fixed) ? data.fixed.filter(isRef) : [];
      const given = Array.isArray(params.ids) ? params.ids.filter(isRef) : [];
      const ref = fixed[0] ?? given[0];
      if (ref) {
        const c = call('verify_fix', { ref });
        return to(
          c,
          `rescan only looked at some files. Call ${c.text}, and the same for each finding you fixed, to check it against the whole project.`,
        );
      }
      const c = call('fix_plan');
      return to(
        c,
        `rescan only looked at some files. Call ${c.text} to see what is left, and call verify_fix for each finding you fix.`,
      );
    }
    case 'grade_history': {
      if (Array.isArray(data.entries) && data.entries.length > 0) {
        const c = call('compare', { since: 'recorded' });
        return to(c, `Call ${c.text} to see what changed since the newest recorded grade.`);
      }
      const c = call('scan_project');
      return to(
        c,
        `Nothing is recorded yet. Tell the user that "npx launch-doctor --record" saves a grade (this server never writes files), and call ${c.text} to see the grade now.`,
      );
    }
    case 'scan_url': {
      if (number(data.total) > 0 && typeof params.url === 'string') {
        const args = { url: params.url, ...(params.skipDatabase === true ? { skipDatabase: true } : {}) };
        return {
          tool: 'scan_url',
          arguments: args,
          say: `Fix what it found in the code or in the settings of the hosting, deploy, then call ${describeCall('scan_url', args)} again to check the deployed site.`,
        };
      }
      return { say: 'The live site has no problems that this check can see, so there is nothing to fix there.' };
    }
    case 'list_checks': {
      const c = call('scan_project');
      return to(
        c,
        `Use these ids with the only and skip options of scan_project, or call ${c.text} to check the project.`,
      );
    }
    case 'list_findings': {
      const cursor = typeof data.nextCursor === 'string' ? data.nextCursor : undefined;
      if (cursor) {
        const { cursor: _old, refresh: _refresh, ...same } = params;
        const args = { ...same, cursor };
        return {
          tool: 'list_findings',
          arguments: args,
          say: `Call ${describeCall('list_findings', args)} for the next page, or call fix_plan to decide what to fix first.`,
        };
      }
      if (number(data.total) > 0) {
        const c = call('fix_plan');
        return to(
          c,
          `Call ${c.text} to decide what to fix first, or explain_finding with an id to understand one finding.`,
        );
      }
      const c = call('coverage');
      return to(c, `No findings match. Change the filters, or call ${c.text} to see what the scan could not check.`);
    }
    case 'coverage': {
      if (left === 'code') {
        const c = call('fix_plan');
        return to(
          c,
          `Tell the user what the scan could not check and the checklist they must do by hand, then call ${c.text} to fix what was found.`,
        );
      }
      return {
        say: `Tell the user what the scan could not check and the checklist they must do by hand${left === 'person' ? ', and that the tasks for a person are still open' : ''}. That ends this check.`,
      };
    }
    case 'grade_path': {
      if (left === 'code') {
        const c = call('fix_plan');
        return to(
          c,
          `Code changes are still waiting: call ${c.text} to do them in order, and check each one with verify_fix.`,
        );
      }
      const c = call('coverage');
      return to(
        c,
        `Tell the user the grade and what holds it down, then call ${c.text} to say what this scan could not check.`,
      );
    }
    case 'compare': {
      if (data.status === 'nothing_to_compare') {
        const c = call('compare', { since: 'session' });
        return to(c, `This scan is now the starting point. Change something, then call ${c.text} again.`);
      }
      if (data.status === 'nothing_recorded') {
        const c = call('compare', { since: 'session' });
        return to(
          c,
          `Nothing is recorded for this project. Tell the user that "npx launch-doctor --record" and "--update-baseline" save it, or change something and call ${c.text} to compare with this session.`,
        );
      }
      if (left === 'code') {
        const c = call('fix_plan');
        return to(c, `Tell the user what changed, then call ${c.text} to see what is left to fix.`);
      }
      return { say: 'Tell the user what changed and the grade now. There is no code change left for you to make.' };
    }
    default: {
      const c = call('scan_project');
      return to(c, `Call ${c.text} to check the project.`);
    }
  }
}
