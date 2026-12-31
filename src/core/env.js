import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export function readJsonFile(file) {
  try {
    return { ok: true, value: JSON.parse(fs.readFileSync(file, 'utf8')) };
  } catch (error) {
    return { ok: false, code: error && error.code ? error.code : 'ERROR', message: error && error.message ? error.message : String(error) };
  }
}

export function defaultHome(env = process.env) {
  return env.DSH_HOME ? path.resolve(env.DSH_HOME) : path.join(os.homedir(), '.dsh');
}

/**
 * Resolve the profile directory from an explicit name/path, the launcher
 * environment, or the profile list under `<home>/profiles`.
 */
export function resolveProfileDir({ home, profile, env = process.env }) {
  if (profile) {
    const looksLikePath = path.isAbsolute(profile) || profile.includes('/') || profile.includes('\\');
    const dir = looksLikePath ? path.resolve(profile) : path.join(home, 'profiles', profile);
    return { profileDir: dir, profileName: looksLikePath ? path.basename(dir) : profile, profileSource: looksLikePath ? 'path' : 'name', candidates: [] };
  }
  if (env.DSH_PROFILE_DIR) {
    const dir = path.resolve(env.DSH_PROFILE_DIR);
    return { profileDir: dir, profileName: env.DSH_PROFILE || path.basename(dir), profileSource: 'env', candidates: [] };
  }
  const profilesDir = path.join(home, 'profiles');
  let names = [];
  try {
    names = fs.readdirSync(profilesDir, { withFileTypes: true })
      .filter((entry) => entry.isDirectory() && fs.existsSync(path.join(profilesDir, entry.name, 'package.json')))
      .map((entry) => entry.name)
      .sort();
  } catch {
    names = [];
  }
  if (names.includes('desktop')) return { profileDir: path.join(profilesDir, 'desktop'), profileName: 'desktop', profileSource: 'auto', candidates: names };
  if (names.length === 1) return { profileDir: path.join(profilesDir, names[0]), profileName: names[0], profileSource: 'auto', candidates: names };
  return { profileDir: null, profileName: null, profileSource: 'unresolved', candidates: names };
}
