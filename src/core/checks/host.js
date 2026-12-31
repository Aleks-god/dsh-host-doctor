import fs from 'node:fs';
import { satisfies } from '../semver.js';
import { formatBytes } from '../util.js';

/** Section `host`: process/runtime facts, Node requirement, DSH home, free disk space. */
export function hostChecks(state) {
  const { env } = state;
  const out = [];
  const mode = state.live ? 'DSH Host (plugin)' : 'standalone CLI';
  out.push({
    id: 'host.runtime',
    status: env.runtimeVersion ? 'INFO' : 'WARN',
    title: 'DSH runtime',
    message: `${env.runtimeVersion ? `DSH ${env.runtimeVersion}` : 'DSH version not detected'} · Node ${env.nodeVersion}${env.electronVersion ? ` · Electron ${env.electronVersion}` : ''} · ${env.platform} ${env.arch} · ${mode}${env.runtimeSource ? ` · source: ${env.runtimeSource}` : ''}`,
    ...(env.runtimeVersion ? {} : { hint: 'Pass --install-dir or --runtime-version, or run inside DSH, so the runtime version is known.' }),
  });

  const installManifest = env.installManifest;
  const requiredNode = installManifest && installManifest.engines && typeof installManifest.engines === 'object'
    ? installManifest.engines.node
    : undefined;
  if (typeof requiredNode === 'string' && requiredNode.trim() !== '') {
    const ok = satisfies(env.nodeVersion, requiredNode) === true;
    out.push({
      id: 'host.node',
      status: ok ? 'PASS' : 'FAIL',
      title: 'Node version',
      message: ok
        ? `Node ${env.nodeVersion} satisfies the installed DSH requirement ${requiredNode}`
        : `Node ${env.nodeVersion} does not satisfy the installed DSH requirement ${requiredNode}`,
      ...(ok ? {} : { hint: 'Install a Node.js version accepted by this DSH release.' }),
    });
  } else {
    out.push({
      id: 'host.node',
      status: 'INFO',
      title: 'Node version',
      message: `Node ${env.nodeVersion} (no engines.node is available from the DSH installation)`,
    });
  }

  if (env.installManifestError) {
    out.push({ id: 'host.install-dir', status: 'WARN', title: 'DSH installation', message: env.installManifestError, hint: 'Pass --install-dir pointing at the @deepseek-ai/dsh package directory, or set DSH_INSTALL_DIR.' });
  }

  const homeExists = fs.existsSync(env.home);
  if (!homeExists) {
    out.push({
      id: 'host.home',
      status: 'WARN',
      title: 'DSH home',
      message: `not found: ${env.home}`,
      hint: 'Point --home at the DSH home directory (default: $DSH_HOME or ~/.dsh).',
    });
  } else {
    let writable = true;
    try {
      fs.accessSync(env.home, fs.constants.W_OK);
    } catch {
      writable = false;
    }
    out.push({
      id: 'host.home',
      status: writable ? 'PASS' : 'FAIL',
      title: 'DSH home',
      message: writable ? `${env.home} (writable)` : `not writable: ${env.home}`,
      ...(writable ? {} : { hint: 'The current user needs write access to the DSH home directory.' }),
    });
  }

  if (homeExists) {
    try {
      const stats = fs.statfsSync(env.home);
      const free = Number(stats.bavail) * Number(stats.bsize);
      const total = Number(stats.blocks) * Number(stats.bsize);
      const status = free < 100 * 1024 * 1024 ? 'FAIL' : free < 1024 * 1024 * 1024 ? 'WARN' : 'PASS';
      out.push({
        id: 'host.disk',
        status,
        title: 'Free disk space',
        message: `${formatBytes(free)} free of ${formatBytes(total)} on the DSH home volume`,
        ...(status === 'PASS' ? {} : { hint: 'Free up disk space: sessions, checkpoints and attachments need room.' }),
      });
    } catch (error) {
      out.push({ id: 'host.disk', status: 'WARN', title: 'Free disk space', message: `could not read free space: ${error && error.message ? error.message : String(error)}` });
    }
  }
  return out;
}
