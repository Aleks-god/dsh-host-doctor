import { errorMessage } from '../util.js';

/**
 * Section `live`: facts available only inside the running DSH Host through
 * the pluginManager service (live plugin row phases and bundle health).
 */
export async function liveChecks(state) {
  const out = [];
  const live = state.live;
  if (!live) {
    out.push({
      id: 'live.status',
      status: 'INFO',
      title: 'Live runtime',
      message: 'not running inside the DSH Host: live plugin rows and bundles are unavailable from the CLI',
    });
    return out;
  }

  try {
    const plugins = await live.listPlugins();
    const rows = Array.isArray(plugins) ? plugins : [];
    let active = 0;
    let disabled = 0;
    const problems = [];
    for (const row of rows) {
      const moduleName = row && row.moduleName ? String(row.moduleName) : 'unknown';
      const entry = row && row.entryId ? String(row.entryId) : moduleName;
      if (!row || !row.enabled) {
        disabled += 1;
        continue;
      }
      const phase = row.fiberPhase;
      if (phase === 'active') {
        active += 1;
        continue;
      }
      const diagnostic = row.diagnostic ? ` — ${row.diagnostic}` : '';
      if (phase === 'loading') {
        problems.push(entry);
        out.push({ id: `live.plugin.${entry}`, status: 'INFO', title: 'Plugin row', message: `${moduleName}: still loading${diagnostic}`, hint: 'Re-run the doctor after startup settles.' });
        continue;
      }
      problems.push(entry);
      if (phase === 'failed') {
        out.push({ id: `live.plugin.${entry}`, status: 'FAIL', title: 'Plugin row failed', message: `${moduleName}: fiber failed${diagnostic}`, hint: 'Read the diagnostic; update, disable or remove this plugin.' });
      } else {
        out.push({
          id: `live.plugin.${entry}`,
          status: 'WARN',
          title: 'Plugin row pending',
          message: `${moduleName}: fiberPhase=${String(phase)}${diagnostic}`,
          hint: 'The row is enabled but not active. It may be waiting for a service this DSH version does not provide; check the plugin diagnostic.',
        });
      }
    }
    if (problems.length === 0) {
      out.unshift({ id: 'live.plugins', status: 'PASS', title: 'Live plugin rows', message: `${active} enabled row(s) active, ${disabled} disabled` });
    } else {
      out.unshift({ id: 'live.plugins', status: 'INFO', title: 'Live plugin rows', message: `${active} active, ${disabled} disabled, ${problems.length} need attention: ${problems.join(', ')}` });
    }
  } catch (error) {
    out.push({ id: 'live.plugins', status: 'WARN', title: 'Live plugin rows', message: `pluginManager.listPlugins() failed: ${errorMessage(error)}` });
  }

  try {
    if (typeof live.listBundles !== 'function') throw new Error('listBundles is unavailable');
    const bundles = await live.listBundles();
    const rows = Array.isArray(bundles) ? bundles : [];
    let enabledCount = 0;
    const issues = [];
    for (const bundle of rows) {
      if (!bundle || !bundle.enabled) continue;
      enabledCount += 1;
      const error = bundle.error;
      const errorText = error ? `${error.code || 'error'}${error.diagnostic ? `: ${error.diagnostic}` : ''}` : '';
      if (bundle.availability === 'missing') issues.push({ name: bundle.name, message: `enabled bundle is missing on disk${errorText ? ` (${errorText})` : ''}` });
      else if (error) issues.push({ name: bundle.name, message: `enabled bundle has a problem: ${errorText}` });
      else if (bundle.availability === 'profile' && bundle.installed === false && bundle.source) issues.push({ name: bundle.name, message: 'enabled profile bundle is not installed' });
    }
    if (issues.length === 0) {
      out.push({ id: 'live.bundles', status: 'PASS', title: 'Live bundles', message: `${enabledCount} enabled bundle(s) healthy` });
    } else {
      out.push({ id: 'live.bundles', status: 'INFO', title: 'Live bundles', message: `${enabledCount} enabled bundle(s); ${issues.length} with problems` });
      for (const item of issues) {
        out.push({ id: `live.bundle.${item.name}`, status: 'FAIL', title: 'Bundle', message: `${item.name}: ${item.message}`, hint: 'Install/repair the bundle or disable it in the plugin manager.' });
      }
    }
  } catch (error) {
    out.push({ id: 'live.bundles', status: 'WARN', title: 'Live bundles', message: `pluginManager.listBundles() failed: ${errorMessage(error)}` });
  }

  try {
    if (typeof live.listVersionExemptions === 'function') {
      const info = await live.listVersionExemptions();
      const warnings = info && Array.isArray(info.warnings) ? info.warnings : [];
      const exemptions = info && info.exemptions && typeof info.exemptions === 'object' ? info.exemptions : {};
      const keys = Object.keys(exemptions);
      if (warnings.length > 0) {
        out.push({ id: 'live.exemptions', status: 'WARN', title: 'Version exemptions', message: warnings.map(String).join('; ') });
      } else if (keys.length > 0) {
        out.push({ id: 'live.exemptions', status: 'INFO', title: 'Version exemptions', message: `${keys.length} active exact-version exemption(s): ${keys.join(', ')}` });
      }
    }
  } catch {
    // Optional detail: the static compatibility.json check already covers the file.
  }
  return out;
}
