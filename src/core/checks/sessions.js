import fs from 'node:fs';
import path from 'node:path';
import { formatBytes } from '../util.js';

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
    const stack = [{ dir, depth: 0 }];
    while (stack.length > 0) {
      const current = stack.pop();
      let entries;
      try {
        entries = fs.readdirSync(current.dir, { withFileTypes: true });
      } catch {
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
    out.push({
      id: 'sessions.store',
      status: 'PASS',
      title: 'Session store',
      message: `${buckets} project folder(s), ${sessionDirs} session folder(s), ${files} file(s), ${formatBytes(bytes)}${truncated ? ' (scan truncated)' : ''}`,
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
