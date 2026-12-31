import { defineTool } from '@deepseek-ai/dsh-tools';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DoctorUsageError } from './src/core/run.js';
import { runDoctorWithRepair } from './src/core/repair.js';
import { formatText, exitCodeOf } from './src/core/report.js';
import { ALL_SECTIONS } from './src/core/sections.js';
import { errorMessage } from './src/core/util.js';

export const name = 'dsh-host-doctor';
export const inject = ['tools', 'commands'];

/**
 * Locate the @deepseek-ai/dsh installation from inside the running Host.
 * The Host process does not always inherit DSH_INSTALL_DIR, so resolve the
 * DSH runtime from either the module resolution that loaded this plugin, or
 * the Electron resources directory, or the environment as a last resort.
 */
function resolveInstallDir() {
  if (process.env.DSH_INSTALL_DIR) return process.env.DSH_INSTALL_DIR;
  try {
    const resolved = import.meta.resolve('@deepseek-ai/dsh-app-boot');
    if (resolved && resolved.startsWith('file:')) {
      const entry = fileURLToPath(resolved);
      const packageDir = path.dirname(path.dirname(entry)); // <pkg>/lib/index.js -> <pkg>
      const nodeModules = path.dirname(path.dirname(packageDir));
      const candidate = path.join(nodeModules, '@deepseek-ai', 'dsh');
      if (fs.existsSync(path.join(candidate, 'package.json'))) return candidate;
    }
  } catch {
    // module resolution hooks may not expose import.meta.resolve
  }
  try {
    if (process.resourcesPath) {
      const candidate = path.join(process.resourcesPath, 'app.asar', 'dsh', 'node_modules', '@deepseek-ai', 'dsh');
      if (fs.existsSync(path.join(candidate, 'package.json'))) return candidate;
    }
  } catch {
    // not an Electron process
  }
  return undefined;
}

/** Adapter over the live Host services that only exist inside DSH. */
function liveAdapter(ctx) {
  const pluginManager = ctx.get('pluginManager');
  if (!pluginManager || typeof pluginManager.listPlugins !== 'function') return null;
  return {
    listPlugins: () => pluginManager.listPlugins(),
    listBundles: () => (typeof pluginManager.listBundles === 'function' ? pluginManager.listBundles() : Promise.resolve([])),
    listVersionExemptions: () => (typeof pluginManager.listVersionExemptions === 'function'
      ? pluginManager.listVersionExemptions()
      : Promise.resolve({ exemptions: {}, warnings: [] })),
  };
}

async function resolveWorkspace(ctx, requested, agent, signal) {
  if (requested) return requested;
  const workingDirectory = ctx.get('workingDirectory');
  if (workingDirectory && typeof workingDirectory.ensure === 'function' && agent) {
    try {
      return await workingDirectory.ensure(agent, signal);
    } catch {
      // fall back to the Host process directory
    }
  }
  return process.cwd();
}

async function diagnose(ctx, { workspace, sections, agent, signal, explicitWorkspace, redact, repair }) {
  const profileContext = ctx.get('profileContext');
  return runDoctorWithRepair({
    workspace,
    workspaceExplicit: explicitWorkspace,
    sections,
    live: liveAdapter(ctx),
    installDir: resolveInstallDir(),
    runtimeVersion: profileContext && profileContext.runtimeVersion ? profileContext.runtimeVersion : undefined,
    signal,
    redact: Boolean(redact),
    repair,
  });
}

const SUMMARY_SCHEMA = {
  type: 'object',
  required: true,
  additionalProperties: false,
  properties: {
    pass: { type: 'integer', required: true },
    warn: { type: 'integer', required: true },
    fail: { type: 'integer', required: true },
    info: { type: 'integer', required: true },
  },
};

export function apply(ctx) {
  ctx.tools.register(defineTool({
    name: 'dsh_doctor',
    description: 'Run host diagnostics for DeepSeek Harness: runtime and Node versions, profile manifest and dependencies, plugin compatibility with the running DSH, bundle manifests, live plugin row phases, Windows ACL and path checks, disk space and session storage. Diagnosis is read-only by default and returns a readable report with a pass/warn/fail summary. Use when DSH misbehaves, a plugin does not load, or after upgrading DSH. repair="plan" previews safe automatic fixes without changing anything; repair="apply" performs them (edits the profile package.json/compatibility.json with JSON backups, moves leftover session temp files to a quarantine folder) and re-runs the diagnostics — use apply only when the user explicitly asks to repair.',
    parameters: {
      workspace: { type: 'string', description: 'Directory to inspect as the workspace; defaults to the session working directory.' },
      sections: { type: 'array', items: { type: 'string' }, description: `Optional section ids to limit the report: ${ALL_SECTIONS.join(', ')}.` },
      brief: { type: 'boolean', description: 'Return only warnings and failures (plus the summary). Useful for long reports.' },
      redact: { type: 'boolean', description: 'Mask local paths and user names with placeholders (<home>, <workspace>, ...) before returning the report.' },
      repair: { type: 'string', description: 'Optional repair mode: "plan" previews safe automatic fixes without changing anything; "apply" performs them with backups and re-checks. Use "apply" only on an explicit user request.' },
      repairIds: { type: 'array', items: { type: 'string' }, description: 'Optional repair ids to limit a plan/apply (for example bundles.dedupe, exemptions.remove-stale, sessions.quarantine-tmp).' },
    },
    output: {
      schema: {
        type: 'object',
        additionalProperties: false,
        properties: {
          ok: { type: 'boolean', required: true },
          exitCode: { type: 'integer', required: true },
          report: { type: 'string', required: true },
          summary: SUMMARY_SCHEMA,
        },
      },
      render: (_args, value) => [{ type: 'text', text: value.report }],
    },
    async execute(args, exec) {
      const requested = typeof args.workspace === 'string' && args.workspace.trim() ? args.workspace.trim() : null;
      const workspace = await resolveWorkspace(ctx, requested, exec.agent, exec.signal);
      const result = await diagnose(ctx, {
        workspace,
        sections: args.sections,
        agent: exec.agent,
        signal: exec.signal,
        explicitWorkspace: Boolean(requested),
        redact: args.redact,
        repair: typeof args.repair === 'string' && args.repair.trim()
          ? { mode: args.repair.trim().toLowerCase(), only: args.repairIds }
          : undefined,
      });
      return {
        ok: result.ok,
        exitCode: exitCodeOf(result),
        report: formatText(result, { color: false, brief: Boolean(args.brief) }),
        summary: result.summary,
      };
    },
  }));

  ctx.commands.register({
    definitionId: 'dsh-host-doctor',
    name: 'doctor',
    description: 'Diagnose the DeepSeek Harness host environment (read-only by default; repair with repair/apply)',
    input: { hint: '[sections...] [brief] [redact] [repair|apply [ids...]]' },
    async handler(invocation) {
      try {
        const raw = String(invocation.rawInput || '').trim();
        if (raw === 'help' || raw === '--help') {
          return { kind: 'success', text: `Usage: /doctor [sections...] [brief] [redact] [repair [ids...] | apply [ids...]] — run host diagnostics for this DSH environment. Sections: ${ALL_SECTIONS.join(', ')}. brief shows only warnings and failures; redact masks local paths and user names; repair previews safe automatic fixes without changing anything; apply performs them with backups and re-checks (ids such as bundles.dedupe select actions). Without repair/apply nothing is modified.` };
        }
        const tokens = raw ? raw.split(/[\s,]+/).filter(Boolean) : [];
        let brief = false;
        let redact = false;
        let repairMode = null;
        const repairIds = [];
        const sectionTokens = [];
        for (const token of tokens) {
          const lower = token.toLowerCase();
          if (lower === 'brief' || lower === '--brief' || lower === 'problems') brief = true;
          else if (lower === 'redact' || lower === '--redact') redact = true;
          else if (lower === 'repair' || lower === '--repair') repairMode = repairMode || 'plan';
          else if (lower === 'apply' || lower === '--apply') repairMode = 'apply';
          else if (repairMode && token.includes('.')) repairIds.push(token);
          else sectionTokens.push(token);
        }
        const sections = sectionTokens.length > 0 ? sectionTokens : undefined;
        const workspace = await resolveWorkspace(ctx, null, invocation.agent, undefined);
        const repair = repairMode ? { mode: repairMode, only: repairIds } : undefined;
        const result = await diagnose(ctx, { workspace, sections, agent: invocation.agent, explicitWorkspace: false, redact, repair });
        return { kind: result.summary.fail > 0 ? 'error' : 'success', text: formatText(result, { color: false, brief }) };
      } catch (error) {
        if (error instanceof DoctorUsageError) {
          return { kind: 'error', text: `${error.message}\nUsage: /doctor [sections...] [brief] [redact] [repair [ids...] | apply [ids...]] — sections: ${ALL_SECTIONS.join(', ')}` };
        }
        return { kind: 'error', text: `DSH Host Doctor failed: ${errorMessage(error)}` };
      }
    },
  });
}
