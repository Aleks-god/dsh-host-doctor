/** Section `compatibility`: each installed package against the running DSH version. */
export function compatibilityChecks(state) {
  const runtimeVersion = state.env.runtimeVersion;
  if (!runtimeVersion) {
    return [{
      id: 'compat.audit',
      status: 'WARN',
      title: 'Plugin compatibility',
      message: 'DSH runtime version is unknown; the compatibility audit was skipped',
      hint: 'Pass --install-dir or --runtime-version, or run inside DSH.',
    }];
  }
  const evaluator = state.evaluator || { kind: 'none', label: 'not evaluated', evaluate: () => undefined };
  const out = [{
    id: 'compat.evaluator',
    status: 'INFO',
    title: 'Compatibility evaluator',
    message: evaluator.label || String(evaluator.kind),
  }];

  for (const pkg of state.packages) {
    if (!pkg.manifest) continue; // reported by profile checks
    const id = `compat.${pkg.name}`;
    const version = typeof pkg.manifest.version === 'string' ? pkg.manifest.version : (pkg.version || '?');
    let issue;
    let evaluatorError = null;
    if (evaluator.evalResults && evaluator.evalResults.has(pkg.name)) {
      const row = evaluator.evalResults.get(pkg.name);
      if (row.missing) continue;
      if (row.error) evaluatorError = row.error;
      else if (row.compatible === true) issue = undefined;
      else issue = row.issue === null ? undefined : row.issue;
    } else {
      try {
        issue = evaluator.evaluate(pkg.manifest, state.exemptions || {});
      } catch (error) {
        evaluatorError = error && error.message ? error.message : String(error);
      }
    }
    if (evaluatorError) {
      out.push({ id, status: 'WARN', title: 'Plugin compatibility', message: `${pkg.name}@${version}: evaluator error: ${evaluatorError}` });
      continue;
    }
    if (issue === undefined) {
      out.push({ id, status: 'PASS', title: 'Plugin compatibility', message: `${pkg.name}@${version} accepts DSH ${runtimeVersion}` });
      continue;
    }
    const reasons = issue && issue.requirements && typeof issue.requirements === 'object'
      ? Object.entries(issue.requirements).map(([key, value]) => `${key}=${value}`).join('; ')
      : 'unknown requirements';
    if (issue && issue.exempted === true) {
      out.push({
        id,
        status: 'WARN',
        title: 'Plugin compatibility',
        message: `${pkg.name}@${version} is incompatible with DSH ${runtimeVersion} but runs with an exact-version exemption (${reasons})`,
        hint: 'Update the plugin; revoke the exemption once a compatible release exists.',
      });
    } else {
      out.push({
        id,
        status: 'FAIL',
        title: 'Plugin compatibility',
        message: `${pkg.name}@${version} is incompatible with DSH ${runtimeVersion}: ${reasons}`,
        hint: `Update ${pkg.name} to a version that accepts DSH ${runtimeVersion}, or disable it.`,
      });
    }
  }
  return out;
}
