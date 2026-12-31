import fs from 'node:fs';
import path from 'node:path';
import { errorMessage } from './util.js';

export const MAX_SESSION_FILES = 20000;

/**
 * One read-only traversal of the session store. Shared by the `sessions`
 * checks and the repair planner so both agree on what counts as a leftover.
 */
export function scanSessions(home, { maxFiles = MAX_SESSION_FILES } = {}) {
  const dir = path.join(home, 'sessions');
  const result = {
    dir,
    exists: fs.existsSync(dir),
    rootError: null,
    unreadable: 0,
    buckets: 0,
    sessionDirs: 0,
    files: 0,
    bytes: 0,
    emptyFiles: [],
    tmpFiles: [],
    truncated: false,
    fileLimit: maxFiles,
  };
  if (!result.exists) return result;
  const stack = [{ dir, depth: 0 }];
  while (stack.length > 0) {
    const current = stack.pop();
    let entries;
    try {
      entries = fs.readdirSync(current.dir, { withFileTypes: true });
    } catch (error) {
      if (current.depth === 0) result.rootError = errorMessage(error);
      else result.unreadable += 1;
      continue;
    }
    for (const entry of entries) {
      const full = path.join(current.dir, entry.name);
      if (entry.isDirectory()) {
        if (current.depth === 0) result.buckets += 1;
        if (/^session-/.test(entry.name)) result.sessionDirs += 1;
        if (current.depth < 4) stack.push({ dir: full, depth: current.depth + 1 });
      } else if (entry.isFile()) {
        if (result.files >= maxFiles) {
          result.truncated = true;
          break;
        }
        let st;
        try {
          st = fs.statSync(full);
        } catch {
          continue;
        }
        result.files += 1;
        result.bytes += st.size;
        if (st.size === 0 && /\.jsonl\.zstd$/.test(entry.name)) result.emptyFiles.push(full);
        if (/\.tmp$/.test(entry.name)) result.tmpFiles.push(full);
      }
    }
    if (result.truncated) break;
  }
  return result;
}
