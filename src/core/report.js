import { TOOL_NAME, TOOL_TITLE } from '../version.js';
import { formatChangesText } from './compare.js';

const COLORS = { PASS: '\x1b[32m', WARN: '\x1b[33m', FAIL: '\x1b[31m', INFO: '\x1b[36m', DIM: '\x1b[2m', RESET: '\x1b[0m' };

function paint(text, color, enabled) {
  return enabled ? `${color}${text}${COLORS.RESET}` : text;
}

/** Exit code contract: 1 when any check failed, 1 for warnings under --strict, otherwise 0. */
export function exitCodeOf(result, { strict = false } = {}) {
  if (!result || !result.summary) return 2;
  if (result.summary.fail > 0) return 1;
  if (strict && result.summary.warn > 0) return 1;
  return 0;
}

function isProblem(check) {
  return check.status === 'WARN' || check.status === 'FAIL';
}

function repairPlanLines(repairs, { maxItems = 8 } = {}) {
  const lines = [];
  const plan = Array.isArray(repairs.plan) ? repairs.plan : [];
  const list = (items) => {
    const shown = items.slice(0, maxItems).join(', ');
    return items.length > maxItems ? `${shown}, … (+${items.length - maxItems} more)` : shown;
  };
  if (repairs.mode === 'plan') {
    if (plan.length === 0) {
      lines.push('Repair plan: no safe automatic repairs are needed.');
    } else {
      lines.push(`Repair plan: ${plan.length} action${plan.length === 1 ? '' : 's'} available (preview only — nothing was changed; add --apply to fix):`);
      for (const item of plan) lines.push(`  - ${item.id} — ${item.title} (${item.count}): ${list(item.items)}`);
      lines.push('    backups are written before any edit; --only <ids> selects actions');
    }
  } else if (repairs.mode === 'apply') {
    const execution = repairs.execution || {};
    const results = Array.isArray(execution.results) ? execution.results : [];
    const applied = results.filter((row) => row.status === 'applied').length;
    const unchanged = results.filter((row) => row.status === 'unchanged').length;
    const failed = results.filter((row) => row.status === 'error').length;
    lines.push(`Repair: ${applied} applied, ${unchanged} already clean, ${failed} failed`);
    for (const row of results) {
      const detail = row.status === 'applied'
        ? ` (${row.count})${row.error ? ` — ${row.error}` : ''}`
        : ` — ${row.error || row.reason || row.status}`;
      lines.push(`  [${row.status}] ${row.id} — ${row.title}${detail}`);
    }
    if (execution.backupRoot) lines.push(`  backups: ${execution.backupRoot} (${(execution.backups || []).length} file(s))`);
    if (execution.quarantineRoot) lines.push(`  quarantined: ${(execution.quarantined || []).length} file(s) in ${execution.quarantineRoot}`);
    const verification = repairs.verification;
    if (verification) {
      const summary = verification.summary || {};
      lines.push(`  verified: ${summary.pass} pass, ${summary.warn} warn, ${summary.fail} fail, ${summary.info} info — ${verification.ok ? 'RESULT: OK' : 'RESULT: PROBLEMS'}`);
      if (Array.isArray(verification.remainingProblems) && verification.remainingProblems.length > 0) {
        lines.push(`  remaining problems: ${verification.remainingProblems.map((problem) => `${problem.id} (${problem.status})`).join(', ')}`);
      }
    }
  }
  if (Array.isArray(repairs.notApplicable) && repairs.notApplicable.length > 0) {
    lines.push(`  requested repair ids with no applicable action: ${repairs.notApplicable.join(', ')}`);
  }
  return lines;
}

function headerLines(result) {
  const env = result.environment || {};
  const profile = env.profile || {};
  const runtime = env.runtime || {};
  const node = env.node || {};
  const lines = [];
  const name = result.generator && result.generator.name ? result.generator.name : TOOL_NAME;
  const version = result.generator && result.generator.version ? result.generator.version : '';
  lines.push(`${paint(`${name} ${version}`.trim(), COLORS.DIM, false)} — ${result.generatedAt}${result.redacted ? ' (redacted)' : ''}`);
  const runtimeParts = [
    runtime.version ? `DSH ${runtime.version}` : 'DSH version unknown',
    `Node ${node.version || '?'}${node.electron ? ` (Electron ${node.electron})` : ''}`,
    `${env.platform || '?'} ${env.arch || ''}`.trim(),
    env.mode === 'dsh-host' ? 'inside DSH Host' : 'CLI',
  ];
  lines.push(`Runtime: ${runtimeParts.join(' · ')}`);
  lines.push(`Profile: ${profile.name ? `${profile.name} ` : ''}${profile.dir ? `(${profile.dir})` : '(not resolved)'}`);
  if (env.workspace) lines.push(`Workspace: ${env.workspace}`);
  return lines;
}

export function formatText(result, { color = false, brief = false } = {}) {
  const lines = headerLines(result);
  lines[0] = paint(lines[0], COLORS.DIM, color);
  if (result.changes) lines.push('', formatChangesText(result.changes));
  if (result.repairs) lines.push('', ...repairPlanLines(result.repairs));
  lines.push('');
  const checks = result.checks || [];
  const visible = brief ? checks.filter(isProblem) : checks;
  let section = null;
  for (const check of visible) {
    if (check.section !== section) {
      section = check.section;
      lines.push(paint(String(section), COLORS.DIM, color));
    }
    const tag = paint(`[${check.status}]`, COLORS[check.status] || '', color);
    lines.push(`  ${tag} ${check.id} — ${check.title}: ${check.message}`);
    if (check.hint) lines.push(`      ${paint(`hint: ${check.hint}`, COLORS.DIM, color)}`);
  }
  if (brief && visible.length === 0) lines.push('No warnings or failures.');
  const summary = result.summary || { pass: 0, warn: 0, fail: 0, info: 0 };
  lines.push('');
  lines.push(`Summary: ${summary.pass} pass, ${summary.warn} warn, ${summary.fail} fail, ${summary.info} info — ${result.ok ? paint('RESULT: OK', COLORS.PASS, color) : paint('RESULT: PROBLEMS', COLORS.FAIL, color)}`);
  return lines.join('\n');
}

/** Escape a value for inline GitHub-flavoured Markdown. */
function md(value) {
  return String(value)
    .replace(/\s*\r?\n\s*/g, ' ')
    .replace(/\\/g, '\\\\')
    .replace(/([`*_[\]<>|#])/g, '\\$1');
}

function renderChangesMarkdown(changes) {
  const lines = ['## Changes since baseline', ''];
  const baseline = changes.baseline || {};
  lines.push(`Baseline: ${baseline.generator ? md(baseline.generator) : 'unknown'}${baseline.generatedAt ? `, ${md(baseline.generatedAt)}` : ''}`, '');
  const total = changes.fixed.length + changes.newProblems.length + changes.statusChanged.length + changes.added.length + changes.removed.length;
  if (total === 0) {
    lines.push('No changes since the baseline.', '');
    return lines;
  }
  const describe = (item) => `\`${item.id}\` (${md(item.from || 'new')} → ${md(item.to)})`;
  if (changes.fixed.length > 0) lines.push(`- **Fixed (${changes.fixed.length}):** ${changes.fixed.map(describe).join(', ')}`);
  if (changes.newProblems.length > 0) lines.push(`- **New problems (${changes.newProblems.length}):** ${changes.newProblems.map(describe).join(', ')}`);
  if (changes.statusChanged.length > 0) lines.push(`- **Status changes (${changes.statusChanged.length}):** ${changes.statusChanged.map(describe).join(', ')}`);
  const added = changes.added.filter((item) => !changes.newProblems.some((problem) => problem.id === item.id));
  if (added.length > 0) lines.push(`- **Added (${added.length}):** ${added.map((item) => `\`${item.id}\` (${md(item.status)})`).join(', ')}`);
  if (changes.removed.length > 0) lines.push(`- **Removed (${changes.removed.length}):** ${changes.removed.map((item) => `\`${item.id}\` (${md(item.status)})`).join(', ')}`);
  lines.push('');
  return lines;
}

function markdownCheck(check) {
  const lines = [`- **[${check.status}]** \`${check.id}\` — ${md(check.title)}: ${md(check.message)}`];
  if (check.hint) lines.push(`  - hint: ${md(check.hint)}`);
  return lines;
}

function renderRepairsMarkdown(repairs) {
  const lines = [];
  const plan = Array.isArray(repairs.plan) ? repairs.plan : [];
  if (repairs.mode === 'plan') {
    lines.push('## Repair plan', '');
    if (plan.length === 0) {
      lines.push('No safe automatic repairs are needed.', '');
    } else {
      lines.push(`Preview only — nothing was changed. ${plan.length} action${plan.length === 1 ? '' : 's'} available (run with \`--apply\` to fix; backups are written first):`, '');
      for (const item of plan) lines.push(`- \`${item.id}\` — ${md(item.title)} (${item.count}): ${md(item.items.join(', '))}`);
      lines.push('');
    }
  } else if (repairs.mode === 'apply') {
    lines.push('## Repair results', '');
    const execution = repairs.execution || {};
    const results = Array.isArray(execution.results) ? execution.results : [];
    for (const row of results) {
      const detail = row.status === 'applied'
        ? `(${row.count})${row.error ? ` — ${md(row.error)}` : ''}`
        : `— ${md(row.error || row.reason || row.status)}`;
      lines.push(`- **[${row.status}]** \`${row.id}\` — ${md(row.title)} ${detail}`);
    }
    if (execution.backupRoot) lines.push(`- **Backups:** \`${execution.backupRoot}\` (${(execution.backups || []).length} file(s))`);
    if (execution.quarantineRoot) lines.push(`- **Quarantined:** ${(execution.quarantined || []).length} file(s) in \`${execution.quarantineRoot}\``);
    const verification = repairs.verification;
    if (verification) {
      const summary = verification.summary || {};
      lines.push(`- **Verification:** ${verification.ok ? 'OK' : 'PROBLEMS'} — ${summary.fail} fail, ${summary.warn} warn, ${summary.pass} pass, ${summary.info} info`);
      if (Array.isArray(verification.remainingProblems) && verification.remainingProblems.length > 0) {
        lines.push(`- **Remaining problems:** ${verification.remainingProblems.map((problem) => `\`${problem.id}\` (${problem.status})`).join(', ')}`);
      }
    }
    lines.push('');
  }
  if (Array.isArray(repairs.notApplicable) && repairs.notApplicable.length > 0) {
    lines.push(`Requested repair ids with no applicable action: ${repairs.notApplicable.map((id) => `\`${id}\``).join(', ')}`, '');
  }
  return lines;
}

/** Render the report as GitHub-flavoured Markdown, ready to paste into an issue or discussion. */
export function formatMarkdown(result, { brief = false } = {}) {
  const env = result.environment || {};
  const profile = env.profile || {};
  const runtime = env.runtime || {};
  const node = env.node || {};
  const summary = result.summary || { pass: 0, warn: 0, fail: 0, info: 0 };
  const name = result.generator && result.generator.name ? result.generator.name : TOOL_NAME;
  const version = result.generator && result.generator.version ? result.generator.version : '';
  const lines = [];
  lines.push(`# ${md(`${name} ${version}`.trim())} report${result.redacted ? ' (redacted)' : ''}`, '');
  lines.push(`**Result:** ${result.ok ? 'OK' : 'PROBLEMS'} — ${summary.fail} fail, ${summary.warn} warn, ${summary.pass} pass, ${summary.info} info`, '');
  const runtimeParts = [
    runtime.version ? `DSH ${runtime.version}` : 'DSH version unknown',
    `Node ${node.version || '?'}${node.electron ? ` (Electron ${node.electron})` : ''}`,
    `${env.platform || '?'} ${env.arch || ''}`.trim(),
    env.mode === 'dsh-host' ? 'inside DSH Host' : 'CLI',
  ];
  lines.push(`- **Generated:** \`${result.generatedAt || '?'}\``);
  lines.push(`- **Runtime:** \`${runtimeParts.join(' · ')}\``);
  lines.push(`- **Profile:** \`${profile.name || '(not resolved)'}\` — \`${profile.dir || '(no directory)'}\``);
  if (env.workspace) lines.push(`- **Workspace:** \`${env.workspace}\``);
  lines.push('');
  if (result.changes) lines.push(...renderChangesMarkdown(result.changes));
  if (result.repairs) lines.push(...renderRepairsMarkdown(result.repairs));
  const checks = result.checks || [];
  if (brief) {
    lines.push('## Problems', '');
    const problems = checks.filter(isProblem);
    if (problems.length === 0) lines.push('No warnings or failures.');
    for (const check of problems) lines.push(...markdownCheck(check));
    lines.push('');
  } else {
    let section = null;
    for (const check of checks) {
      if (check.section !== section) {
        section = check.section;
        if (lines[lines.length - 1] !== '') lines.push('');
        lines.push(`## ${md(section)}`, '');
      }
      lines.push(...markdownCheck(check));
    }
    lines.push('');
  }
  return lines.join('\n').replace(/\n+$/, '');
}

export function formatJson(result) {
  return JSON.stringify(result, null, 2);
}

export { TOOL_TITLE };
