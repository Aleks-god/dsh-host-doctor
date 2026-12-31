import fs from 'node:fs';
import path from 'node:path';

export const PACKAGE_NAME_RE = /^(?:@[a-z0-9][a-z0-9._-]*\/)?[a-z0-9][a-z0-9._-]*$/i;

/** Walk up from the DSH installation looking for a package in a sibling node_modules. */
export function findInstallPackage(installDir, name) {
  if (!installDir || !PACKAGE_NAME_RE.test(name)) return null;
  let dir = path.resolve(installDir);
  for (let depth = 0; depth < 6; depth += 1) {
    const candidate = path.join(dir, 'node_modules', ...name.split('/'));
    if (fs.existsSync(path.join(candidate, 'package.json'))) return candidate;
    const parent = path.dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  return null;
}

/** Normalise `dsh.bundle.patch` (string or array) to a list of relative paths. */
export function patchEntries(bundle) {
  if (!bundle || typeof bundle !== 'object') return null;
  const raw = bundle.patch;
  if (raw === undefined) return { entries: [], invalid: [] };
  const list = Array.isArray(raw) ? raw : [raw];
  const entries = [];
  const invalid = [];
  for (const item of list) {
    if (typeof item === 'string' && item.trim() !== '') entries.push(item);
    else invalid.push(item);
  }
  return { entries, invalid };
}

/**
 * Static health of an installed package's bundle declaration:
 * hasBundle=false when the package declares no dsh.bundle; otherwise the
 * malformed field, invalid patch entries and missing patch files are listed.
 */
export function analyzeBundle(pkg) {
  const manifest = pkg && pkg.manifest;
  const bundle = manifest && manifest.dsh && typeof manifest.dsh === 'object' ? manifest.dsh.bundle : undefined;
  if (bundle === undefined) return { hasBundle: false, malformed: null, invalidEntries: [], missingFiles: [] };
  const parsed = patchEntries(bundle);
  if (!parsed) return { hasBundle: true, malformed: 'dsh.bundle is not an object', invalidEntries: [], missingFiles: [] };
  const missingFiles = parsed.entries.filter((rel) => !fs.existsSync(path.resolve(pkg.dir, rel)));
  return { hasBundle: true, malformed: null, invalidEntries: parsed.invalid, missingFiles };
}

/** Whether a declared package can serve as a healthy bundle (for repair planning). */
export function bundleProblem(pkg) {
  if (!pkg.manifest) return 'package is missing or unreadable';
  const info = analyzeBundle(pkg);
  if (!info.hasBundle) return 'package has no dsh.bundle manifest';
  if (info.malformed) return info.malformed;
  if (info.invalidEntries.length > 0) return 'dsh.bundle.patch has invalid entries';
  if (info.missingFiles.length > 0) return `bundle patch file missing: ${info.missingFiles.join(', ')}`;
  return null;
}
