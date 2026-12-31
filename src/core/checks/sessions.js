import fs from 'node:fs';
import path from 'node:path';
import { formatBytes } from '../util.js';
import { scanSessions } from '../sessions-scan.js';

/** Section `sessions`: store presence, size, zero-byte session files and leftover temp files. */
export function sessionsChecks(state) {
  const out = [];
  const home = state.env.home;
  const scan = scanSessions(home);
  if (!scan.exists) {
    out.push({ id: 'sessions.store', status: 'INFO', title: 'Session store', message: `no sessions directory at ${scan.dir} (not created yet)` });
  } else if (scan.rootError) {
    out.push({
      id: 'sessions.store',
      status: 'WARN',
      title: 'Session store',
      message: `cannot read the session store at ${scan.dir}: ${scan.rootError}`,
      hint: 'Check permissions on the sessions directory; the session inventory could not be inspected.',
    });
  } else {
    const emptyFiles = scan.emptyFiles.length;
    const tmpFiles = scan.tmpFiles.length;
    out.push({
      id: 'sessions.store',
      status: scan.unreadable > 0 ? 'WARN' : 'PASS',
      title: 'Session store',
      message: `${scan.buckets} project folder(s), ${scan.sessionDirs} session folder(s), ${scan.files} file(s), ${formatBytes(scan.bytes)}${scan.truncated ? ' (scan truncated)' : ''}${scan.unreadable > 0 ? ` · ${scan.unreadable} unreadable folder(s) skipped` : ''}`,
      ...(scan.unreadable > 0 ? { hint: 'Some session folders could not be listed; check permissions if sessions seem missing.' } : {}),
    });
    if (emptyFiles > 0) {
      out.push({ id: 'sessions.empty', status: 'WARN', title: 'Empty session files', message: `${emptyFiles} zero-byte session file(s) found`, hint: 'Inspect them before deleting anything; zero-byte session records may be remnants of failed writes.' });
    }
    if (tmpFiles > 0) {
      out.push({ id: 'sessions.tmp', status: 'WARN', title: 'Temporary files', message: `${tmpFiles} *.tmp file(s) left in the session store`, hint: 'Leftovers from an interrupted write; inspect before removing.' });
    }
  }
  const storages = path.join(home, 'storages');
  out.push({
    id: 'sessions.storages',
    status: fs.existsSync(storages) ? 'PASS' : 'INFO',
    title: 'Plugin storage',
    message: fs.existsSync(storages) ? `${storages} present` : `no storages directory at ${storages} (not created yet)`,
  });
  return out;
}
