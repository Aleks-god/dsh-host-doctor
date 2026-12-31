import fs from 'node:fs';
import path from 'node:path';
import { satisfies } from '../semver.js';

const PACKAGE_NAME_RE = /^(?:@[a-z0-9][a-z0-9._-]*\/)?[a-z0-9][a-z0-9._-]*$/i;

/** Walk up from the DSH installation looking for a sibling node_modules package. */
function findInstallPackage(installDir, name) {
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
function patchEntries(bundle) {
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

/** Section `profile`: manifest, dependencies, bundle manifests, patch file, lockfile, exemptions. */
export function profileChecks(state) {
  const { env, profileManifest, profileManifestError, packages } = state;
  const out = [];
  const profileDir = env.profile ? env.profile.profileDir : null;

  if (!profileDir) {
    const candidates = env.profile && Array.isArray(env.profile.candidates) ? env.profile.candidates : [];
    out.push({
      id: 'profile.manifest',
      status: 'FAIL',
      title: 'Profile',
      message: candidates.length > 1 ? `cannot choose a profile; candidates: ${candidates.join(', ')}` : 'no DSH profile found',
      hint: 'Pass --profile <name|dir> (for example --profile desktop).',
    });
    return out;
  }
  if (!fs.existsSync(profileDir)) {
    out.push({
      id: 'profile.manifest',
      status: 'FAIL',
      title: 'Profile manifest',
      message: `profile directory not found: ${profileDir}`,
      hint: 'Check --profile/--home; run DSH once to create the profile.',
    });
    return out;
  }
  if (profileManifestError) {
    out.push({
      id: 'profile.manifest',
      status: 'FAIL',
      title: 'Profile manifest',
      message: `cannot read ${path.join(profileDir, 'package.json')}: ${profileManifestError}`,
      hint: 'Fix or restore the profile package.json.',
    });
  } else if (profileManifest) {
    out.push({
      id: 'profile.manifest',
      status: 'PASS',
      title: 'Profile manifest',
      message: `${profileManifest.name || '(unnamed profile)'}${profileManifest.version ? ` ${profileManifest.version}` : ''} at ${profileDir} · ${packages.length} dependencies`,
    });
  }

  const otherProfiles = Array.isArray(state.otherProfiles) ? state.otherProfiles : [];
  if (otherProfiles.length > 0) {
    out.push({
      id: 'profile.others',
      status: 'INFO',
      title: 'Other profiles',
      message: `${otherProfiles.length} other profile${otherProfiles.length === 1 ? '' : 's'} found but not inspected: ${otherProfiles.join(', ')}`,
      hint: `Inspect one with --profile <name>; this report covers ${env.profile.profileName || path.basename(profileDir)} only.`,
    });
  }

  // Enabled bundle names are needed while checking each package below.
  const rawBundles = profileManifest && profileManifest.dsh && profileManifest.dsh.profile ? profileManifest.dsh.profile.bundles : undefined;
  const bundleNames = Array.isArray(rawBundles) ? rawBundles.filter((item) => typeof item === 'string') : [];
  const enabledBundles = new Set(bundleNames);

  const failures = [];
  const warnings = [];
  for (const pkg of packages) {
    const id = `profile.dep.${pkg.name}`;
    if (pkg.readCode === 'ENOENT') {
      failures.push(pkg.name);
      out.push({
        id,
        status: 'FAIL',
        title: 'Dependency installed',
        message: `${pkg.name} is declared as ${pkg.spec} but node_modules/${pkg.name}/package.json is missing`,
        hint: 'Reinstall the profile dependencies (run the DSH plugin installer or `pnpm install` in the profile).',
      });
      continue;
    }
    if (!pkg.manifest) {
      failures.push(pkg.name);
      out.push({
        id,
        status: 'FAIL',
        title: 'Dependency manifest',
        message: `${pkg.name}: package.json is unreadable: ${pkg.readError || 'invalid JSON'}`,
        hint: 'Reinstall or repair this package.',
      });
      continue;
    }
    if (pkg.isLink && pkg.linkTargetExists === false) {
      failures.push(pkg.name);
      out.push({
        id,
        status: 'FAIL',
        title: 'Local dependency target',
        message: `${pkg.name} links to a missing path: ${pkg.linkTarget}`,
        hint: 'Fix the dependency spec in the profile package.json or restore the linked directory.',
      });
    }

    // Installed version against the declared range (link/file/alias/tag specs
    // are not semver ranges and are skipped silently).
    if (pkg.version) {
      const satisfied = satisfies(pkg.version, pkg.spec);
      if (satisfied === false) {
        warnings.push(pkg.name);
        out.push({
          id,
          status: 'WARN',
          title: 'Dependency version',
          message: `${pkg.name}: declared ${pkg.spec} but installed ${pkg.version} does not satisfy that range`,
          hint: `Reinstall ${pkg.name} so node_modules matches the profile manifest, or update the declared spec.`,
        });
      }
    }

    // Bundle manifest health: a declared patch file that is missing breaks the
    // bundle; an enabled bundle without dsh.bundle is not a bundle at all.
    const bundle = pkg.manifest.dsh && typeof pkg.manifest.dsh === 'object' ? pkg.manifest.dsh.bundle : undefined;
    if (bundle !== undefined) {
      const parsed = patchEntries(bundle);
      if (!parsed) {
        warnings.push(pkg.name);
        out.push({
          id: `profile.bundle.${pkg.name}`,
          status: 'WARN',
          title: 'Bundle manifest',
          message: `${pkg.name}: dsh.bundle is not an object`,
          hint: 'Reinstall or update this plugin; dsh.bundle must be an object with a patch path.',
        });
      } else {
        if (parsed.invalid.length > 0) {
          warnings.push(pkg.name);
          out.push({
            id: `profile.bundle.${pkg.name}`,
            status: 'WARN',
            title: 'Bundle manifest',
            message: `${pkg.name}: dsh.bundle.patch contains ${parsed.invalid.length} non-string or empty entr${parsed.invalid.length === 1 ? 'y' : 'ies'}`,
            hint: 'Reinstall or update this plugin; dsh.bundle.patch must be a path or an array of paths.',
          });
        }
        const missing = parsed.entries.filter((rel) => !fs.existsSync(path.resolve(pkg.dir, rel)));
        if (missing.length > 0) {
          const enabled = enabledBundles.has(pkg.name);
          failures.push(pkg.name);
          out.push({
            id: `profile.bundle.${pkg.name}`,
            status: enabled ? 'FAIL' : 'WARN',
            title: 'Bundle patch',
            message: `${pkg.name}: dsh.bundle.patch points to missing file${missing.length === 1 ? '' : 's'}: ${missing.join(', ')}`,
            hint: enabled
              ? 'The bundle is enabled but its patch is missing; reinstall or update the plugin, or disable it.'
              : 'Reinstall or update this plugin; DSH will fail to load its bundle patch if enabled.',
          });
        }
      }
    } else if (enabledBundles.has(pkg.name)) {
      warnings.push(pkg.name);
      out.push({
        id: `profile.bundle.${pkg.name}.manifest`,
        status: 'WARN',
        title: 'Enabled bundle',
        message: `${pkg.name} is enabled in dsh.profile.bundles but its package has no dsh.bundle manifest`,
        hint: 'Update the plugin to a DSH 0.4 bundle, disable it, or remove it from dsh.profile.bundles.',
      });
    }
  }
  if (state.dependenciesMalformed) {
    failures.push('(dependencies)');
    out.push({
      id: 'profile.dependencies',
      status: 'WARN',
      title: 'Dependencies',
      message: 'the profile package.json "dependencies" field is not an object',
      hint: 'Restore the dependencies map in the profile package.json.',
    });
  }
  if (packages.length > 0) {
    const problems = [...new Set([...failures, ...warnings])];
    out.push({
      id: 'profile.dependencies',
      status: problems.length === 0 ? 'PASS' : 'INFO',
      title: 'Dependencies',
      message: problems.length === 0
        ? `${packages.length} declared dependencies are present and match their declared ranges in node_modules`
        : `${packages.length - problems.length} of ${packages.length} dependencies ok; problems: ${problems.join(', ')}`,
    });
  }

  if (profileManifest) {
    if (rawBundles !== undefined && !Array.isArray(rawBundles)) {
      out.push({ id: 'profile.bundles', status: 'WARN', title: 'Enabled bundles', message: 'dsh.profile.bundles is not an array', hint: 'Fix the profile manifest.' });
    } else {
      const names = bundleNames;
      const nonString = Array.isArray(rawBundles) ? rawBundles.length - names.length : 0;
      const duplicates = [...new Set(names.filter((name, index) => names.indexOf(name) !== index))];
      const depByName = new Map(packages.map((pkg) => [pkg.name, pkg]));
      const brokenEnabled = names.filter((name) => depByName.has(name) && !depByName.get(name).manifest);
      // Names that are neither a declared profile dependency nor a package of
      // the DSH installation itself. Skipped when the installation is unreadable.
      const installKnown = Boolean(env.installManifest && env.installDir);
      const unknown = installKnown
        ? [...new Set(names)].filter((name) => !depByName.has(name) && !findInstallPackage(env.installDir, name))
        : [];
      if (nonString > 0) {
        out.push({ id: 'profile.bundles', status: 'WARN', title: 'Enabled bundles', message: `dsh.profile.bundles contains ${nonString} non-string entr${nonString === 1 ? 'y' : 'ies'}`, hint: 'Use package names (strings) in dsh.profile.bundles.' });
      }
      if (duplicates.length > 0) {
        out.push({ id: 'profile.bundles', status: 'WARN', title: 'Enabled bundles', message: `duplicate bundle entries: ${duplicates.join(', ')}`, hint: 'Remove duplicates from dsh.profile.bundles.' });
      }
      if (brokenEnabled.length > 0) {
        out.push({ id: 'profile.bundles', status: 'FAIL', title: 'Enabled bundles', message: `enabled bundles whose package is missing or unreadable: ${brokenEnabled.join(', ')}`, hint: 'Install the bundle or remove it from dsh.profile.bundles.' });
      }
      if (unknown.length > 0) {
        out.push({
          id: 'profile.bundles',
          status: 'WARN',
          title: 'Enabled bundles',
          message: `enabled bundle(s) not provided by any profile dependency or the DSH installation: ${unknown.join(', ')}`,
          hint: 'Check the name (a typo disables the bundle silently) or install the plugin that provides it.',
        });
      }
      if (nonString === 0 && duplicates.length === 0 && brokenEnabled.length === 0 && unknown.length === 0) {
        out.push({ id: 'profile.bundles', status: 'PASS', title: 'Enabled bundles', message: `${names.length} enabled bundle${names.length === 1 ? '' : 's'} in dsh.profile.bundles` });
      }
    }
  }

  const patchPath = path.join(profileDir, 'cordis.patch.yml');
  if (!fs.existsSync(patchPath)) {
    out.push({ id: 'profile.patch', status: 'WARN', title: 'Profile patch', message: 'cordis.patch.yml not found', hint: 'Optional unless this profile relies on custom patches.' });
  } else {
    try {
      const text = fs.readFileSync(patchPath, 'utf8');
      if (text.trim() === '') out.push({ id: 'profile.patch', status: 'WARN', title: 'Profile patch', message: 'cordis.patch.yml is empty' });
      else if (/^\t/m.test(text)) out.push({ id: 'profile.patch', status: 'WARN', title: 'Profile patch', message: 'cordis.patch.yml contains tab indentation (YAML forbids tabs)', hint: 'Replace tabs with spaces.' });
      else out.push({ id: 'profile.patch', status: 'PASS', title: 'Profile patch', message: `cordis.patch.yml readable (${Buffer.byteLength(text)} bytes)` });
    } catch (error) {
      out.push({ id: 'profile.patch', status: 'FAIL', title: 'Profile patch', message: `cannot read cordis.patch.yml: ${error && error.message ? error.message : String(error)}` });
    }
  }

  const lockPath = path.join(profileDir, 'pnpm-lock.yaml');
  const hasLock = fs.existsSync(lockPath);
  out.push({
    id: 'profile.lockfile',
    status: hasLock ? 'PASS' : 'WARN',
    title: 'Lockfile',
    message: hasLock ? 'pnpm-lock.yaml present' : 'pnpm-lock.yaml not found',
    ...(hasLock ? {} : { hint: 'Install the profile dependencies so pnpm writes a lockfile.' }),
  });

  const exemptionKeys = Object.keys(state.exemptions || {});
  const installedKeys = new Set(packages.filter((pkg) => pkg.manifest).map((pkg) => `${pkg.manifest.name || pkg.name}@${pkg.manifest.version}`));
  const staleExemptions = state.exemptionsError ? [] : exemptionKeys.filter((key) => !installedKeys.has(key));
  const malformedExemptions = state.exemptionsError
    ? []
    : exemptionKeys.filter((key) => !Array.isArray(state.exemptions[key]) || state.exemptions[key].some((item) => typeof item !== 'string'));
  let compatibilityStatus;
  let compatibilityMessage;
  let compatibilityHint;
  if (state.exemptionsError) {
    compatibilityStatus = 'WARN';
    compatibilityMessage = `compatibility.json is unreadable: ${state.exemptionsError}`;
  } else if (state.exemptionsFileExists) {
    compatibilityMessage = `compatibility.json present (${exemptionKeys.length} exact-version exemption${exemptionKeys.length === 1 ? '' : 's'})`;
    if (malformedExemptions.length > 0) {
      compatibilityStatus = 'WARN';
      compatibilityMessage += ` · malformed entries (expected an array of runtime versions): ${malformedExemptions.join(', ')}`;
      compatibilityHint = 'Fix compatibility.json; an exemption maps "name@version" to an array of exact DSH versions.';
    } else if (staleExemptions.length > 0) {
      compatibilityStatus = 'INFO';
      compatibilityMessage += ` · ${staleExemptions.length} stale (no installed package matches): ${staleExemptions.join(', ')}`;
      compatibilityHint = 'Remove stale entries from compatibility.json; they no longer apply to any installed plugin.';
    } else {
      compatibilityStatus = 'PASS';
    }
  } else {
    compatibilityStatus = 'INFO';
    compatibilityMessage = 'no compatibility.json (no version exemptions granted)';
  }
  out.push({
    id: 'profile.compatibility',
    status: compatibilityStatus,
    title: 'Version exemptions',
    message: compatibilityMessage,
    ...(compatibilityHint ? { hint: compatibilityHint } : {}),
  });
  return out;
}
