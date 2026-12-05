import { createHash } from 'node:crypto';
import { GRADE_GROUPS, groupGrade, overall, scoreCategory, toGrade } from '../src/grade.js';
import { CHECKS } from '../src/index.js';
import type { CategoryResult, Finding, Report, Severity } from '../src/types.js';

/** How many findings each category has. A category left out has none; `applicable: false` marks it as not used. */
export type Spec = Record<string, { critical?: number; warning?: number; applicable?: boolean }>;

/**
 * A report built from counts, for tests that need more findings than a real project can produce (the rules cap their
 * own findings). The scores, grades and counts come from the real grading functions, so the report is consistent.
 */
export function syntheticReport(spec: Spec): Report {
  const categories: CategoryResult[] = CHECKS.map((check) => {
    const s = spec[check.id] ?? {};
    const applicable = s.applicable ?? true;
    const findings: Finding[] = [];
    const add = (severity: Severity, n: number) => {
      for (let i = 0; i < n; i++) {
        const idx = findings.length;
        const file = `src/${check.id}/file${idx % 40}.ts`;
        const rule = `${check.id}-rule-${idx % 7}`;
        const hash = createHash('sha256').update(`${check.id}:${severity}:${idx}`).digest('hex');
        findings.push({
          id: rule,
          severity,
          title: `${check.id} ${severity} ${idx}`,
          why: 'A made-up finding.',
          fixPrompt: 'A made-up fix.',
          location: { file, line: idx + 1 },
          ref: hash.slice(0, 8),
          fingerprint: `${rule}|${file}|${hash.slice(8, 24)}`,
        });
      }
    };
    add('critical', s.critical ?? 0);
    add('warning', s.warning ?? 0);
    const out = { applicable, findings: applicable ? findings : [], passed: [], manual: [] };
    const score = applicable ? scoreCategory(out) : null;
    return {
      ...out,
      id: check.id,
      name: check.name,
      weight: check.weight,
      score,
      grade: score === null ? null : toGrade(score),
    };
  });
  const summary = overall(categories);
  return {
    tool: 'launch-doctor',
    version: '0.0.0-test',
    root: '/synthetic',
    projectName: 'synthetic',
    stack: [],
    filesScanned: 1,
    truncated: false,
    ignored: 0,
    unknownIgnoreIds: [],
    ...summary,
    grades: {
      security: groupGrade(categories, GRADE_GROUPS.security),
      launch: groupGrade(categories, GRADE_GROUPS.launch),
    },
    categories,
    generatedAt: '2026-12-05T00:00:00.000Z',
  };
}
