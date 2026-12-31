import fs from 'node:fs';
import { execFile } from 'node:child_process';

function accessOk(target, mode) {
  try {
    fs.accessSync(target, mode);
    return true;
  } catch {
    return false;
  }
}

function icacls(target) {
  return new Promise((resolve) => {
    execFile('icacls', [target], { encoding: 'buffer', timeout: 8000, windowsHide: true, maxBuffer: 8 * 1024 * 1024 }, (error, stdout) => {
      if (error) {
        resolve({ ok: false, error: error.message });
        return;
      }
      resolve({ ok: true, text: Buffer.isBuffer(stdout) ? stdout.toString('latin1') : String(stdout) });
    });
  });
}

/** Read-only interpretation of icacls output. Localized names stay opaque; SIDs and masks are ASCII. */
export function analyzeAcl(text) {
  const appContainers = new Set();
  for (const match of String(text).matchAll(/S-1-15-2-(\d+(?:-\d+)*)/g)) {
    if (match[1] === '1' || match[1] === '2') continue; // well-known ALL [RESTRICTED] APPLICATION PACKAGES
    appContainers.add(`S-1-15-2-${match[1]}`);
  }
  const sandboxGrants = (String(text).match(/S-1-4-\d+(?:-\d+)*/g) || []).length;
  const denies = (String(text).match(/\(DENY\)/g) || []).length;
  return { appContainers: [...appContainers], sandboxGrants, denies };
}

/**
 * Section `filesystem`: workspace accessibility, and on Windows effective
 * access plus read-only ACL heuristics (foreign AppContainer package ACEs,
 * DSH sandbox grants, non-ASCII paths). No ACL is ever modified here.
 */
export async function filesystemChecks(state) {
  const { env } = state;
  const out = [];
  const workspace = env.workspace;
  if (!fs.existsSync(workspace)) {
    out.push({
      id: 'fs.workspace',
      status: env.workspaceExplicit ? 'FAIL' : 'WARN',
      title: 'Workspace',
      message: `directory not found: ${workspace}`,
      hint: 'Pass --workspace <dir>.',
    });
  } else {
    let isDirectory = false;
    try {
      isDirectory = fs.statSync(workspace).isDirectory();
    } catch {
      isDirectory = false;
    }
    if (!isDirectory) {
      out.push({ id: 'fs.workspace', status: 'FAIL', title: 'Workspace', message: `not a directory: ${workspace}` });
    } else if (!accessOk(workspace, fs.constants.R_OK | fs.constants.X_OK)) {
      out.push({ id: 'fs.workspace', status: 'FAIL', title: 'Workspace', message: `not readable: ${workspace}`, hint: 'Check file permissions for the current user.' });
    } else {
      out.push({ id: 'fs.workspace', status: 'PASS', title: 'Workspace', message: `${workspace} (readable)` });
    }
  }

  if (env.platform !== 'win32') return out;

  const targets = [
    ['workspace', workspace],
    ['home', env.home],
    ['profile', env.profile ? env.profile.profileDir : null],
  ].filter(([, target]) => target && fs.existsSync(target));

  for (const [label, target] of targets) {
    if (!accessOk(target, fs.constants.R_OK | fs.constants.W_OK)) {
      out.push({
        id: `win.access.${label}`,
        status: 'FAIL',
        title: 'Windows write access',
        message: `the current user cannot read/write: ${target}`,
        hint: 'Check Windows file permissions for this directory. For sandbox-specific permission failures use the diagnose-windows-sandbox-acl skill.',
      });
    }
    const acl = await icacls(target);
    if (!acl.ok) {
      out.push({ id: `win.acl.${label}`, status: 'WARN', title: 'Windows ACL', message: `icacls failed for ${target}: ${acl.error}` });
      continue;
    }
    const info = analyzeAcl(acl.text);
    if (info.appContainers.length > 0) {
      out.push({
        id: `win.acl.${label}`,
        status: 'WARN',
        title: 'Windows ACL',
        message: `${target}: AppContainer package ACE(s) present: ${info.appContainers.join(', ')}`,
        hint: 'Such entries can block DSH sandbox file access. Diagnose and repair with the diagnose-windows-sandbox-acl skill, or remove the entries as an administrator.',
      });
    } else {
      out.push({
        id: `win.acl.${label}`,
        status: 'PASS',
        title: 'Windows ACL',
        message: `${target}: no foreign AppContainer package ACEs (DSH sandbox grants: ${info.sandboxGrants}, deny ACEs: ${info.denies} — informational)`,
      });
    }
  }

  const nonAscii = [env.home, env.profile ? env.profile.profileDir : null, workspace]
    .filter(Boolean)
    .filter((p) => /[^\x00-\x7F]/.test(p));
  if (nonAscii.length > 0) {
    out.push({
      id: 'win.paths',
      status: 'WARN',
      title: 'Windows paths',
      message: `non-ASCII characters in: ${nonAscii.join('; ')}`,
      hint: 'Some child processes and plugins mis-handle non-ASCII Windows paths. Prefer ASCII-only paths for the DSH home and workspaces if you hit such failures.',
    });
  } else {
    out.push({ id: 'win.paths', status: 'PASS', title: 'Windows paths', message: 'DSH home, profile and workspace paths are ASCII-only' });
  }
  return out;
}
