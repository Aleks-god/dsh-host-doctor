import { buildState } from './state.js';
import { createEvaluator } from './evaluator.js';
import { normalizeSections, ALL_SECTIONS } from './sections.js';
import { hostChecks } from './checks/host.js';
import { profileChecks } from './checks/profile.js';
import { compatibilityChecks } from './checks/compatibility.js';
import { liveChecks } from './checks/live.js';
import { filesystemChecks } from './checks/filesystem.js';
import { sessionsChecks } from './checks/sessions.js';
import { TOOL_NAME, TOOL_VERSION } from '../version.js';
import { errorMessage } from './util.js';
import { redactResult } from './redact.js';
import { compareReports, baselineShapeError } from './compare.js';

export class DoctorUsageError extends Error {
  constructor(message) {
    super(message);
    this.name = 'DoctorUsageError';
  }
}

const RUNNERS = {
  host: (state) => hostChecks(state),
  profile: (state) => profileChecks(state),
  compatibility: (state) => compatibilityChecks(state),
  live: (state) => liveChecks(state),
  filesystem: (state) => filesystemChecks(state),
  sessions: (state) => sessionsChecks(state),
};

/**
 * Run the requested diagnostic sections and return one structured report.
 * Never mutates the environment; every check is isolated so one failure does
 * not hide the rest of the report.
 *
 * @param {object} [options]
 * @param {string} [options.home] DSH home directory
 * @param {string} [options.profile] profile name or path
 * @param {string} [options.profileDir] explicit profile directory (takes precedence)
 * @param {string} [options.workspace] workspace directory to inspect
 * @param {boolean} [options.workspaceExplicit] whether the workspace was requested explicitly
 * @param {string} [options.installDir] @deepseek-ai/dsh installation directory
 * @param {string} [options.runtimeVersion] explicit DSH runtime version
 * @param {string|string[]} [options.sections] section ids
 * @param {object|null} [options.live] live adapter { listPlugins, listBundles, listVersionExemptions }
 * @param {object} [options.evaluator] override evaluator
 * @param {object} [options.env] environment variables (default process.env)
 * @param {number} [options.now] fixed clock for deterministic tests
 * @param {boolean} [options.strict] make warnings fail the exit code contract
 * @param {boolean} [options.redact] mask local paths and user names in the result
 * @param {object} [options.baseline] previous --json report to compare against
 * @param {AbortSignal} [options.signal]
 */
export async function runDoctor(options = {}) {
  const { sections, unknown } = normalizeSections(options.sections);
  if (unknown.length > 0) throw new DoctorUsageError(`unknown section(s): ${unknown.join(', ')}; valid sections: ${ALL_SECTIONS.join(', ')}`);
  if (options.baseline !== undefined && options.baseline !== null) {
    const shapeError = baselineShapeError(options.baseline);
    if (shapeError) throw new DoctorUsageError(`invalid baseline report: ${shapeError}`);
  }
  const state = buildState(options, options.env || process.env);
  state.live = options.live || null;
  state.evaluator = options.evaluator || await createEvaluator({
    installDir: state.env.installDir,
    runtimeVersion: state.env.runtimeVersion,
    profileDir: state.env.profile ? state.env.profile.profileDir : null,
    env: options.env || process.env,
  });

  const checks = [];
  for (const section of sections) {
    if (options.signal && options.signal.aborted) {
      checks.push({ section, id: `${section}.aborted`, status: 'WARN', title: 'Cancelled', message: 'diagnostics were cancelled before this section ran' });
      continue;
    }
    try {
      const rows = await RUNNERS[section](state, options);
      for (const row of rows) checks.push({ section, ...row });
    } catch (error) {
      checks.push({
        section,
        id: `${section}.internal`,
        status: 'FAIL',
        title: 'Internal check failure',
        message: `${section} checks crashed: ${errorMessage(error)}`,
        hint: 'This is a bug in DSH Host Doctor; please report it with the stack trace.',
      });
    }
  }
  const summary = { pass: 0, warn: 0, fail: 0, info: 0 };
  for (const check of checks) {
    const key = String(check.status || '').toLowerCase();
    if (Object.hasOwn(summary, key)) summary[key] += 1;
  }
  const env = state.env;
  const strict = Boolean(options.strict);
  const result = {
    schemaVersion: 1,
    generator: { name: TOOL_NAME, version: TOOL_VERSION },
    generatedAt: new Date(options.now !== undefined ? options.now : Date.now()).toISOString(),
    ok: summary.fail === 0,
    exitCode: summary.fail > 0 || (strict && summary.warn > 0) ? 1 : 0,
    summary,
    sections,
    environment: {
      mode: state.live ? 'dsh-host' : 'cli',
      home: env.home,
      workspace: env.workspace,
      profile: {
        name: env.profile ? env.profile.profileName : null,
        dir: env.profile ? env.profile.profileDir : null,
        source: env.profile ? env.profile.profileSource : null,
        candidates: env.profile && Array.isArray(env.profile.candidates) ? env.profile.candidates : [],
      },
      runtime: { version: env.runtimeVersion, source: env.runtimeSource, installDir: env.installDir },
      node: { version: env.nodeVersion, electron: env.electronVersion },
      platform: env.platform,
      arch: env.arch,
      release: env.osRelease,
      evaluator: state.evaluator ? state.evaluator.kind : 'none',
    },
    checks,
  };
  const final = options.redact ? redactResult(result) : result;
  if (options.baseline !== undefined && options.baseline !== null) {
    final.changes = compareReports(final, options.baseline);
  }
  return final;
}
