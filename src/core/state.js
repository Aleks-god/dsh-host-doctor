import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { readJsonFile, resolveProfileDir } from './env.js';

/**
 * Collect every filesystem fact the checks need. Nothing here mutates the
 * environment and no secret-bearing file is read: only package.json files,
 * compatibility.json and directory metadata.
 */
export function buildState(options = {}, env = process.env) {
  const home = path.resolve(options.home || env.DSH_HOME || path.join(os.homedir(), '.dsh'));
  const profile = options.profileDir
    ? {
      profileDir: path.resolve(options.profileDir),
      profileName: options.profileName || path.basename(path.resolve(options.profileDir)),
      profileSource: 'explicit',
      candidates: [],
    }
    : resolveProfileDir({ home, profile: options.profile, env });

  const workspace = path.resolve(options.workspace || options.cwd || process.cwd());
  const workspaceExplicit = options.workspaceExplicit !== undefined ? Boolean(options.workspaceExplicit) : Boolean(options.workspace);

  const installDir = options.installDir
    ? path.resolve(options.installDir)
    : (env.DSH_INSTALL_DIR ? path.resolve(env.DSH_INSTALL_DIR) : null);
  let installManifest = null;
  let installManifestError = null;
  if (installDir) {
    const read = readJsonFile(path.join(installDir, 'package.json'));
    if (read.ok && read.value && read.value.name === '@deepseek-ai/dsh') installManifest = read.value;
    else if (read.ok) installManifestError = `unexpected package ${JSON.stringify(read.value && read.value.name)} (expected @deepseek-ai/dsh)`;
    else installManifestError = read.code === 'ENOENT' ? `package.json not found in ${installDir}` : read.message;
  }
  const runtimeVersion = options.runtimeVersion || (installManifest && installManifest.version) || null;
  const runtimeSource = options.runtimeVersion ? 'explicit' : (installManifest ? 'install-manifest' : null);

  const profileDir = profile.profileDir;
  let profileManifest = null;
  let profileManifestError = null;
  if (profileDir) {
    const read = readJsonFile(path.join(profileDir, 'package.json'));
    if (read.ok && read.value && typeof read.value === 'object' && !Array.isArray(read.value)) profileManifest = read.value;
    else profileManifestError = read.ok ? 'package.json is not a JSON object' : read.message;
  }

  const packages = [];
  const dependenciesMalformed = Boolean(profileManifest && profileManifest.dependencies !== undefined
    && (profileManifest.dependencies === null || typeof profileManifest.dependencies !== 'object' || Array.isArray(profileManifest.dependencies)));
  const dependencies = profileManifest && profileManifest.dependencies && typeof profileManifest.dependencies === 'object' && !Array.isArray(profileManifest.dependencies)
    ? profileManifest.dependencies
    : {};
  for (const [name, rawSpec] of Object.entries(dependencies)) {
    const spec = typeof rawSpec === 'string' ? rawSpec : String(rawSpec);
    const dir = path.join(profileDir, 'node_modules', ...name.split('/'));
    const manifestPath = path.join(dir, 'package.json');
    const read = readJsonFile(manifestPath);
    const manifest = read.ok && read.value && typeof read.value === 'object' ? read.value : null;
    const isLink = spec.startsWith('link:') || spec.startsWith('file:');
    let linkTarget = null;
    let linkTargetExists = null;
    if (isLink) {
      const raw = spec.slice(spec.indexOf(':') + 1);
      linkTarget = path.resolve(profileDir, raw);
      linkTargetExists = fs.existsSync(linkTarget);
    }
    packages.push({
      name,
      spec,
      dir,
      manifestPath,
      manifest,
      readCode: read.ok ? null : read.code,
      readError: read.ok ? null : read.message,
      version: manifest && typeof manifest.version === 'string' ? manifest.version : null,
      isLink,
      linkTarget,
      linkTargetExists,
    });
  }
  packages.sort((a, b) => a.name.localeCompare(b.name));

  // Other profiles under <home>/profiles that this run does not inspect.
  let otherProfiles = [];
  if (profileDir) {
    const profilesDir = path.join(home, 'profiles');
    const canon = (value) => (process.platform === 'win32' ? value.toLowerCase() : value);
    const looksLikeProfile = (dir) => {
      const read = readJsonFile(path.join(dir, 'package.json'));
      if (!read.ok || !read.value || typeof read.value !== 'object' || Array.isArray(read.value)) return false;
      const manifest = read.value;
      return (typeof manifest.name === 'string' && manifest.name.startsWith('dsh-profile'))
        || Boolean(manifest.dsh && typeof manifest.dsh === 'object');
    };
    try {
      otherProfiles = fs.readdirSync(profilesDir, { withFileTypes: true })
        .filter((entry) => entry.isDirectory() && looksLikeProfile(path.join(profilesDir, entry.name)))
        .map((entry) => entry.name)
        .filter((name) => canon(path.resolve(profilesDir, name)) !== canon(path.resolve(profileDir)))
        .sort();
    } catch {
      otherProfiles = [];
    }
  }

  let exemptions = {};
  let exemptionsError = null;
  let exemptionsFileExists = false;
  if (profileDir && fs.existsSync(profileDir)) {
    const file = path.join(profileDir, 'compatibility.json');
    if (fs.existsSync(file)) {
      exemptionsFileExists = true;
      const read = readJsonFile(file);
      if (read.ok && read.value && typeof read.value === 'object' && !Array.isArray(read.value)) exemptions = read.value;
      else exemptionsError = read.ok ? 'compatibility.json is not a JSON object' : read.message;
    }
  }

  return {
    env: {
      home,
      profile,
      installDir,
      installManifest,
      installManifestError,
      runtimeVersion,
      runtimeSource,
      workspace,
      workspaceExplicit,
      nodeVersion: options.nodeVersion || process.versions.node,
      electronVersion: process.versions.electron || null,
      platform: options.platform || process.platform,
      arch: process.arch,
      osRelease: os.release(),
    },
    profileManifest,
    profileManifestError,
    dependenciesMalformed,
    packages,
    otherProfiles,
    exemptions,
    exemptionsError,
    exemptionsFileExists,
    live: null,
    evaluator: { kind: 'none', label: 'not evaluated', evaluate: () => undefined },
  };
}
