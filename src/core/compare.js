/**
 * Compare two doctor reports (a baseline produced earlier with --json and the
 * current result). Only stable check ids and statuses are used, so reports
 * taken on different machines or after redaction remain comparable.
 */

const PROBLEM_STATUSES = new Set(['FAIL', 'WARN']);

function isProblem(status) {
  return PROBLEM_STATUSES.has(status);
}

function validChecks(report) {
  return report && Array.isArray(report.checks)
    ? report.checks.filter((check) => check && typeof check.id === 'string' && typeof check.status === 'string')
    : null;
}

export function baselineShapeError(report) {
  if (!report || typeof report !== 'object' || Array.isArray(report)) return 'baseline is not a JSON object';
  if (!validChecks(report)) return 'baseline has no checks array';
  if (!report.generator || typeof report.generator.name !== 'string') return 'baseline is not a DSH Host Doctor report (generator.name is missing)';
  return null;
}

export function compareReports(current, baseline) {
  const currentChecks = validChecks(current) || [];
  const baselineChecks = validChecks(baseline) || [];
  const baseMap = new Map();
  for (const check of baselineChecks) baseMap.set(check.id, check.status);
  const curMap = new Map();
  for (const check of currentChecks) curMap.set(check.id, check.status);

  const changes = {
    baseline: {
      generatedAt: baseline && typeof baseline.generatedAt === 'string' ? baseline.generatedAt : null,
      generator: baseline && baseline.generator
        ? `${baseline.generator.name || '?'}${baseline.generator.version ? ` ${baseline.generator.version}` : ''}`
        : null,
      redacted: Boolean(baseline && baseline.redacted),
    },
    counts: { fixed: 0, newProblems: 0, statusChanged: 0, added: 0, removed: 0, unchanged: 0 },
    fixed: [],
    newProblems: [],
    statusChanged: [],
    added: [],
    removed: [],
  };

  for (const check of currentChecks) {
    const before = baseMap.get(check.id);
    const now = check.status;
    if (before === undefined) {
      changes.added.push({ id: check.id, status: now });
      if (isProblem(now)) changes.newProblems.push({ id: check.id, from: null, to: now });
      continue;
    }
    if (before === now) {
      changes.counts.unchanged += 1;
      continue;
    }
    const wasProblem = isProblem(before);
    const nowProblem = isProblem(now);
    if (wasProblem && !nowProblem) {
      changes.fixed.push({ id: check.id, from: before, to: now });
    } else if (!wasProblem && nowProblem) {
      changes.newProblems.push({ id: check.id, from: before, to: now });
    } else {
      changes.statusChanged.push({ id: check.id, from: before, to: now });
    }
  }
  for (const check of baselineChecks) {
    if (curMap.has(check.id)) continue;
    if (isProblem(check.status)) changes.fixed.push({ id: check.id, from: check.status, to: 'removed' });
    else changes.removed.push({ id: check.id, status: check.status });
  }
  changes.counts.fixed = changes.fixed.length;
  changes.counts.newProblems = changes.newProblems.length;
  changes.counts.statusChanged = changes.statusChanged.length;
  changes.counts.added = changes.added.length;
  changes.counts.removed = changes.removed.length;
  return changes;
}

function listIds(entries, describe) {
  return entries.map(describe).join(', ');
}

/** Render the change summary as indented text lines (without a trailing newline). */
export function formatChangesText(changes) {
  if (!changes) return '';
  const { counts } = changes;
  const header = `Changes since baseline${changes.baseline && changes.baseline.generator ? ` (${changes.baseline.generator}${changes.baseline.generatedAt ? `, ${changes.baseline.generatedAt}` : ''})` : ''}: ${counts.fixed} fixed, ${counts.newProblems} new problem${counts.newProblems === 1 ? '' : 's'}, ${counts.statusChanged} status change${counts.statusChanged === 1 ? '' : 's'}, ${counts.added} added, ${counts.removed} removed`;
  const lines = [header];
  if (changes.fixed.length > 0) lines.push(`  fixed: ${listIds(changes.fixed, (item) => `${item.id} (${item.from} → ${item.to})`)}`);
  if (changes.newProblems.length > 0) lines.push(`  new problem${changes.newProblems.length === 1 ? '' : 's'}: ${listIds(changes.newProblems, (item) => `${item.id} (${item.from || 'new'} → ${item.to})`)}`);
  if (changes.statusChanged.length > 0) lines.push(`  changed: ${listIds(changes.statusChanged, (item) => `${item.id} (${item.from} → ${item.to})`)}`);
  const added = changes.added.filter((item) => !changes.newProblems.some((problem) => problem.id === item.id));
  if (added.length > 0) lines.push(`  added: ${listIds(added, (item) => `${item.id} (${item.status})`)}`);
  if (changes.removed.length > 0) lines.push(`  removed: ${listIds(changes.removed, (item) => `${item.id} (${item.status})`)}`);
  return lines.join('\n');
}
