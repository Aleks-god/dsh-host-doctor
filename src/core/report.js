import { TOOL_NAME, TOOL_TITLE } from '../version.js';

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

export function formatText(result, { color = false } = {}) {
  const env = result.environment || {};
  const profile = env.profile || {};
  const runtime = env.runtime || {};
  const node = env.node || {};
  const lines = [];
  lines.push(`${paint(`${result.generator && result.generator.name ? result.generator.name : TOOL_NAME} ${result.generator && result.generator.version ? result.generator.version : ''}`.trim(), COLORS.DIM, color)} — ${result.generatedAt}`);
  const runtimeParts = [
    runtime.version ? `DSH ${runtime.version}` : 'DSH version unknown',
    `Node ${node.version || '?'}${node.electron ? ` (Electron ${node.electron})` : ''}`,
    `${env.platform || '?'} ${env.arch || ''}`.trim(),
    env.mode === 'dsh-host' ? 'inside DSH Host' : 'CLI',
  ];
  lines.push(`Runtime: ${runtimeParts.join(' · ')}`);
  lines.push(`Profile: ${profile.name ? `${profile.name} ` : ''}${profile.dir ? `(${profile.dir})` : '(not resolved)'}`);
  if (env.workspace) lines.push(`Workspace: ${env.workspace}`);
  lines.push('');
  let section = null;
  for (const check of result.checks || []) {
    if (check.section !== section) {
      section = check.section;
      lines.push(paint(String(section), COLORS.DIM, color));
    }
    const tag = paint(`[${check.status}]`, COLORS[check.status] || '', color);
    lines.push(`  ${tag} ${check.id} — ${check.title}: ${check.message}`);
    if (check.hint) lines.push(`      ${paint(`hint: ${check.hint}`, COLORS.DIM, color)}`);
  }
  const summary = result.summary || { pass: 0, warn: 0, fail: 0, info: 0 };
  lines.push('');
  lines.push(`Summary: ${summary.pass} pass, ${summary.warn} warn, ${summary.fail} fail, ${summary.info} info — ${result.ok ? paint('RESULT: OK', COLORS.PASS, color) : paint('RESULT: PROBLEMS', COLORS.FAIL, color)}`);
  return lines.join('\n');
}

export function formatJson(result) {
  return JSON.stringify(result, null, 2);
}

export { TOOL_TITLE };
