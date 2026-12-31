import fs from 'node:fs';
import path from 'node:path';
import { formatBytes, errorMessage } from '../util.js';

const MAX_FILES = 20000;

/** Section `sessions`: store presence, size, zero-byte session files and leftover temp files. */
export function sessionsChecks(state) {
  const out = [];
  const home = state.env.home;
  const dir = path.join(home, 'sessions');
  if (!fs.existsSync(dir)) {
    out.push({ id: 'sessions.store', status: 'INFO', title: 'Session store', message: `no sessions directory at ${dir} (not created yet)` });
  } else {
    let buckets = 0;
    let sessionDirs = 0;
    let files = 0;
    let bytes = 0;
    let emptyFiles = 0;
    let tmpFiles = 0;
    let truncated = false;
    let unreadable = 0;
    let rootError = null;
    const stack = [{ dir, depth: 0 }];
    while (stack.length > 0) {
      const current = stack.pop();
      let entries;
      try {
        entries = fs.readdirSync(current.dir, { withFileTypes: true });
      } catch (error) {
        if (current.depth === 0) rootError = errorMessage(error);
        else unreadable += 1;
        continue;
      }
      for (const entry of entries) {
        const full = path.join(current.dir, entry.name);
        if (entry.isDirectory()) {
          if (current.depth === 0) buckets += 1;
          if (/^session-/.test(entry.name)) sessionDirs += 1;
          if (current.depth < 4) stack.push({ dir: full, depth: current.depth + 1 });
        } else if (entry.isFile()) {
          if (files >= MAX_FILES) {
            truncated = true;
            break;
          }
          let st;
          try {
            st = fs.statSync(full);
          } catch {
            continue;
          }
          files += 1;
          bytes += st.size;
          if (st.size === 0 && /\.jsonl\.zstd$/.test(entry.name)) emptyFiles += 1;
          if (/\.tmp$/.test(entry.name)) tmpFiles += 1;
        }
      }
      if (truncated) break;
    }
    if (rootError) {
      out.push({
        id: 'sessions.store',
        status: 'WARN',
        title: 'Session store',
        message: `cannot read the session store at ${dir}: ${rootError}`,
        hint: 'Check permissions on the sessions directory; the session inventory could not be inspected.',
      });
    } else {
      out.push({
        id: 'sessions.store',
        status: unreadable > 0 ? 'WARN' : 'PASS',
        title: 'Session store',
        message: `${buckets} project folder(s), ${sessionDirs} session folder(s), ${files} file(s), ${formatBytes(bytes)}${truncated ? ' (scan truncated)' : ''}${unreadable > 0 ? ` · ${unreadable} unreadable folder(s) skipped` : ''}`,
        ...(unreadable > 0 ? { hint: 'Some session folders could not be listed; check permissions if sessions seem missing.' } : {}),
      });
      if (emptyFiles > 0) {
        out.push({ id: 'sessions.empty', status: 'WARN', title: 'Empty session files', message: `${emptyFiles} zero-byte session file(s) found`, hint: 'Inspect them before deleting anything; zero-byte session records may be remnants of failed writes.' });
      }
      if (tmpFiles > 0) {
        out.push({ id: 'sessions.tmp', status: 'WARN', title: 'Temporary files', message: `${tmpFiles} *.tmp file(s) left in the session store`, hint: 'Leftovers from an interrupted write; inspect before removing.' });
      }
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
