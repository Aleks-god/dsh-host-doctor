import os from 'node:os';

function escapeRegExp(text) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Build the ordered placeholder replacements for one report. Longer paths go
 * first so that <profile> wins over <home> when the profile lives under home.
 */
function buildReplacements(environment) {
  const env = environment || {};
  const pairs = [];
  const add = (value, placeholder) => {
    if (typeof value === 'string' && value.trim().length > 1) pairs.push({ from: value, placeholder });
  };
  add(env.profile && env.profile.dir, '<profile>');
  add(env.workspace, '<workspace>');
  add(env.home, '<home>');
  add(env.runtime && env.runtime.installDir, '<install>');
  try {
    const userHome = os.homedir();
    if (userHome && userHome !== env.home) add(userHome, '<user-home>');
  } catch {
    // os.homedir() may throw when the environment has no home directory
  }
  return pairs.sort((a, b) => b.from.length - a.from.length);
}

/**
 * Make a report safe to paste into a bug report or a public discussion.
 * Known absolute paths become placeholders, any other home-directory path
 * loses the user name, and every string in the result is rewritten.
 */
export function redactText(text, environment) {
  let out = String(text);
  for (const { from, placeholder } of buildReplacements(environment)) {
    out = out.replace(new RegExp(escapeRegExp(from), 'gi'), placeholder);
  }
  // Any remaining per-user directory outside the mapped roots: keep the drive
  // letter (or POSIX root) so the shape stays readable, drop the user name.
  out = out.replace(/([A-Za-z]:[\\/]Users[\\/])[^\\/\s"'<>|]+/gi, '$1<user>');
  out = out.replace(/(\/home\/|\/Users\/)[^/\s"'<>|]+/g, '$1<user>');
  return out;
}

function redactValue(value, environment) {
  if (typeof value === 'string') return redactText(value, environment);
  if (Array.isArray(value)) return value.map((item) => redactValue(item, environment));
  if (value && typeof value === 'object') {
    const copy = {};
    for (const [key, item] of Object.entries(value)) copy[key] = redactValue(item, environment);
    return copy;
  }
  return value;
}

/** Return a deep copy of the report with local paths and user names masked. */
export function redactResult(result) {
  const environment = result && result.environment ? result.environment : {};
  const copy = redactValue(result, environment);
  copy.redacted = true;
  return copy;
}
