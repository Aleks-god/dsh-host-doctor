import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { evaluateCompatibilityFallback } from './compatibility.js';

const CHILD_SCRIPT = fileURLToPath(new URL('./eval-child.mjs', import.meta.url));

/**
 * Locate the Electron executable that can run as Node for an ASAR-packaged
 * DSH Desktop installation. Returns null when it cannot be inferred safely.
 */
export function findElectronExecutable(installDir, env = process.env, platform = process.platform) {
  if (!installDir) return null;
  if (env.DSH_NODE_EXECUTABLE && fs.existsSync(env.DSH_NODE_EXECUTABLE)) return env.DSH_NODE_EXECUTABLE;
  const asarAt = installDir.toLowerCase().indexOf('app.asar');
  if (asarAt < 0) return null;
  const resourcesDir = installDir.slice(0, asarAt).replace(/[\\/]+$/, '');
  const appDir = path.dirname(resourcesDir);
  const candidates = [];
  if (platform === 'win32') {
    candidates.push(path.join(appDir, 'DeepSeek Harness.exe'));
    try {
      for (const entry of fs.readdirSync(appDir)) {
        if (entry.toLowerCase().endsWith('.exe')) candidates.push(path.join(appDir, entry));
      }
    } catch {
      // ignore: candidates stay limited
    }
  } else if (platform === 'darwin') {
    candidates.push(path.join(appDir, 'MacOS', 'DeepSeek Harness'));
  } else {
    candidates.push(path.join(appDir, 'deepseek-harness'), path.join(appDir, 'DeepSeek Harness'));
  }
  for (const candidate of candidates) {
    try {
      if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) return candidate;
    } catch {
      // try the next candidate
    }
  }
  return null;
}

/**
 * Best-effort discovery of the default DSH Desktop installation when the CLI
 * is run outside DSH and no DSH_INSTALL_DIR is exported. Returns the virtual
 * path inside app.asar (readable only by Electron's Node, which is exactly
 * what the CLI re-exec provides) or null when nothing is found.
 */
export function defaultDesktopInstallDir(env = process.env, platform = process.platform) {
  if (env.DSH_INSTALL_DIR) return env.DSH_INSTALL_DIR;
  const resourcesCandidates = [];
  if (platform === 'win32') {
    const localAppData = env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');
    resourcesCandidates.push(path.join(localAppData, 'Programs', 'DeepSeek Harness', 'resources'));
  } else if (platform === 'darwin') {
    resourcesCandidates.push('/Applications/DeepSeek Harness.app/Contents/Resources');
  } else {
    resourcesCandidates.push(path.join(os.homedir(), '.local', 'share', 'DeepSeek Harness', 'resources'));
  }
  for (const resources of resourcesCandidates) {
    try {
      if (fs.existsSync(path.join(resources, 'app.asar'))) {
        return path.join(resources, 'app.asar', 'dsh', 'node_modules', '@deepseek-ai', 'dsh');
      }
    } catch {
      // try the next candidate
    }
  }
  return null;
}

async function tryLoadOfficial(installDir) {
  if (!installDir) return null;
  try {
    const req = createRequire(path.join(installDir, 'package.json'));
    const resolved = req.resolve('@deepseek-ai/dsh-app-boot');
    const mod = await import(pathToFileURL(resolved).href);
    return typeof mod.evaluatePluginCompatibility === 'function' ? mod : null;
  } catch {
    return null;
  }
}

function runChild({ executable, installDir, profileDir, runtimeVersion, env }) {
  try {
    const result = spawnSync(executable, [CHILD_SCRIPT, installDir, profileDir, runtimeVersion], {
      env: { ...env, ELECTRON_RUN_AS_NODE: '1' },
      encoding: 'utf8',
      timeout: 25000,
      windowsHide: true,
      maxBuffer: 8 * 1024 * 1024,
    });
    if (result.status !== 0 || !result.stdout) return null;
    const line = result.stdout.trim().split(/\r?\n/).filter(Boolean).pop();
    const parsed = JSON.parse(line);
    if (!parsed || !Array.isArray(parsed.results)) return null;
    const map = new Map();
    for (const item of parsed.results) map.set(item.name, item);
    return map;
  } catch {
    return null;
  }
}

/**
 * Build the compatibility evaluator. Preference order:
 *  1. official `evaluatePluginCompatibility` imported in-process (DSH Host or plain Node install);
 *  2. official evaluator in a child Electron process (DSH Desktop layout from a plain-Node CLI);
 *  3. built-in approximate fallback evaluator.
 */
export async function createEvaluator({ installDir, runtimeVersion, profileDir, env = process.env, executable, allowChild = true } = {}) {
  if (!runtimeVersion) {
    return { kind: 'none', label: 'compatibility audit skipped: DSH runtime version is unknown', evaluate: () => undefined };
  }
  const official = await tryLoadOfficial(installDir);
  if (official) {
    return {
      kind: 'official',
      label: `official dsh-app-boot evaluator, in-process (DSH ${runtimeVersion})`,
      evaluate(manifest, exemptions) {
        return official.evaluatePluginCompatibility(manifest, exemptions, runtimeVersion);
      },
    };
  }
  const childExecutable = executable || findElectronExecutable(installDir, env);
  if (allowChild && installDir && profileDir && childExecutable && fs.existsSync(childExecutable)) {
    const results = runChild({ executable: childExecutable, installDir, profileDir, runtimeVersion, env });
    if (results) {
      return {
        kind: 'official-child',
        label: `official dsh-app-boot evaluator, Electron child process (DSH ${runtimeVersion})`,
        evalResults: results,
        evaluate(manifest, exemptions) {
          return evaluateCompatibilityFallback(manifest, runtimeVersion, exemptions);
        },
      };
    }
  }
  return {
    kind: 'fallback',
    label: 'built-in fallback range evaluator (approximate; official evaluator unavailable)',
    evaluate(manifest, exemptions) {
      return evaluateCompatibilityFallback(manifest, runtimeVersion, exemptions);
    },
  };
}
