import fs from 'node:fs';
import path from 'node:path';

/** Section `profile`: manifest, installed dependencies, bundles, patch file, lockfile, exemptions. */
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

  const problems = [];
  for (const pkg of packages) {
    const id = `profile.dep.${pkg.name}`;
    if (pkg.readCode === 'ENOENT') {
      problems.push(pkg.name);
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
      problems.push(pkg.name);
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
      problems.push(pkg.name);
      out.push({
        id,
        status: 'FAIL',
        title: 'Local dependency target',
        message: `${pkg.name} links to a missing path: ${pkg.linkTarget}`,
        hint: 'Fix the dependency spec in the profile package.json or restore the linked directory.',
      });
    }
  }
  if (packages.length > 0) {
    out.push({
      id: 'profile.dependencies',
      status: problems.length === 0 ? 'PASS' : 'INFO',
      title: 'Dependencies',
      message: problems.length === 0
        ? `${packages.length} declared dependencies are present in node_modules`
        : `${packages.length - problems.length} of ${packages.length} dependencies ok; problems: ${problems.join(', ')}`,
    });
  }

  if (profileManifest) {
    const raw = profileManifest.dsh && profileManifest.dsh.profile ? profileManifest.dsh.profile.bundles : undefined;
    if (raw !== undefined && !Array.isArray(raw)) {
      out.push({ id: 'profile.bundles', status: 'WARN', title: 'Enabled bundles', message: 'dsh.profile.bundles is not an array', hint: 'Fix the profile manifest.' });
    } else {
      const names = Array.isArray(raw) ? raw.filter((item) => typeof item === 'string') : [];
      const duplicates = [...new Set(names.filter((name, index) => names.indexOf(name) !== index))];
      const depByName = new Map(packages.map((pkg) => [pkg.name, pkg]));
      const brokenEnabled = names.filter((name) => depByName.has(name) && !depByName.get(name).manifest);
      if (duplicates.length > 0) {
        out.push({ id: 'profile.bundles', status: 'WARN', title: 'Enabled bundles', message: `duplicate bundle entries: ${duplicates.join(', ')}`, hint: 'Remove duplicates from dsh.profile.bundles.' });
      }
      if (brokenEnabled.length > 0) {
        out.push({ id: 'profile.bundles', status: 'FAIL', title: 'Enabled bundles', message: `enabled bundles whose package is missing or unreadable: ${brokenEnabled.join(', ')}`, hint: 'Install the bundle or remove it from dsh.profile.bundles.' });
      }
      if (duplicates.length === 0 && brokenEnabled.length === 0) {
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

  const exemptionCount = Object.keys(state.exemptions || {}).length;
  out.push({
    id: 'profile.compatibility',
    status: state.exemptionsError ? 'WARN' : state.exemptionsFileExists ? 'PASS' : 'INFO',
    title: 'Version exemptions',
    message: state.exemptionsError
      ? `compatibility.json is unreadable: ${state.exemptionsError}`
      : state.exemptionsFileExists
        ? `compatibility.json present (${exemptionCount} exact-version exemption${exemptionCount === 1 ? '' : 's'})`
        : 'no compatibility.json (no version exemptions granted)',
  });
  return out;
}
