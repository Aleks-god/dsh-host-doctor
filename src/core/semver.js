/**
 * Small SemVer range evaluator used only as a fallback when the official
 * `@deepseek-ai/dsh-app-boot` evaluator is not reachable (for example a
 * standalone CLI run without the DSH installation). It follows the
 * include-prerelease semantics DSH uses: prereleases participate in every
 * comparator, so `>=0.2.2-rc.1 <0.4.0` accepts `0.4.0-rc.1`.
 */

const VERSION_RE = /^v?(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?(?:\+([0-9A-Za-z.-]+))?$/;
const PARTIAL_RE = /^[v=]?(\d+|[xX*])(?:\.(\d+|[xX*]))?(?:\.(\d+|[xX*]))?(?:-([0-9A-Za-z.-]+))?(?:\+[0-9A-Za-z.-]+)?$/;

function prereleaseOf(text) {
  if (!text) return [];
  return text.split('.').map((id) => (/^\d+$/.test(id) ? Number(id) : id));
}

export function parseVersion(input) {
  if (typeof input !== 'string') return null;
  const m = VERSION_RE.exec(input.trim());
  if (!m) return null;
  return { major: Number(m[1]), minor: Number(m[2]), patch: Number(m[3]), prerelease: prereleaseOf(m[4]) };
}

export function compareVersions(a, b) {
  const x = typeof a === 'string' ? parseVersion(a) : a;
  const y = typeof b === 'string' ? parseVersion(b) : b;
  if (!x || !y) throw new TypeError('compareVersions requires two valid versions');
  for (const key of ['major', 'minor', 'patch']) {
    if (x[key] !== y[key]) return x[key] < y[key] ? -1 : 1;
  }
  const xp = x.prerelease || [];
  const yp = y.prerelease || [];
  if (xp.length === 0 && yp.length === 0) return 0;
  if (xp.length === 0) return 1;
  if (yp.length === 0) return -1;
  const length = Math.max(xp.length, yp.length);
  for (let i = 0; i < length; i += 1) {
    const p = xp[i];
    const q = yp[i];
    if (p === undefined) return -1;
    if (q === undefined) return 1;
    if (p === q) continue;
    const pn = typeof p === 'number';
    const qn = typeof q === 'number';
    if (pn && qn) return p < q ? -1 : 1;
    if (pn) return -1;
    if (qn) return 1;
    return p < q ? -1 : 1;
  }
  return 0;
}

function xOnly(value) {
  return value === undefined || value === null || /^[xX*]$/.test(value);
}

function parsePartial(text) {
  const m = PARTIAL_RE.exec(text.trim());
  if (!m) return null;
  const major = xOnly(m[1]) ? undefined : Number(m[1]);
  const minor = xOnly(m[2]) ? undefined : Number(m[2]);
  const patch = xOnly(m[3]) ? undefined : Number(m[3]);
  if (major === undefined) return { any: true };
  const effectiveMinor = minor === undefined ? undefined : minor;
  const effectivePatch = effectiveMinor === undefined ? undefined : patch;
  return { major, minor: effectiveMinor, patch: effectivePatch, prerelease: prereleaseOf(m[4]) };
}

function versionOf(partial, withPrerelease = true) {
  return {
    major: partial.major ?? 0,
    minor: partial.minor ?? 0,
    patch: partial.patch ?? 0,
    prerelease: withPrerelease && partial.prerelease ? [...partial.prerelease] : [],
  };
}

function isFull(partial) {
  return partial.minor !== undefined && partial.patch !== undefined;
}

/** Next version boundary after the last specified component, as `<next-0`. */
function nextBoundary(partial) {
  if (partial.minor === undefined) return { major: partial.major + 1, minor: 0, patch: 0, prerelease: [0] };
  if (partial.patch === undefined) return { major: partial.major, minor: partial.minor + 1, patch: 0, prerelease: [0] };
  return null;
}

function expandToken(token) {
  const m = /^(>=|<=|>|<|=|\^|~)?(.*)$/.exec(token);
  const op = m[1] || '=';
  const partial = parsePartial(m[2]);
  if (!partial) return null;
  if (partial.any) return [{ op: '*' }];
  switch (op) {
    case '=':
      if (isFull(partial)) return [{ op: '=', version: versionOf(partial) }];
      return [{ op: '>=', version: versionOf(partial) }, { op: '<', version: nextBoundary(partial) }];
    case '>':
      if (isFull(partial)) return [{ op: '>', version: versionOf(partial) }];
      return [{ op: '>=', version: nextBoundary(partial) }];
    case '>=':
      return [{ op: '>=', version: versionOf(partial) }];
    case '<':
      if (isFull(partial)) return [{ op: '<', version: versionOf(partial) }];
      return [{ op: '<', version: { major: partial.major, minor: partial.minor ?? 0, patch: partial.patch ?? 0, prerelease: [0] } }];
    case '<=':
      if (isFull(partial)) return [{ op: '<=', version: versionOf(partial) }];
      return [{ op: '<', version: nextBoundary(partial) }];
    case '~': {
      const upper = partial.minor === undefined
        ? { major: partial.major + 1, minor: 0, patch: 0, prerelease: [0] }
        : { major: partial.major, minor: partial.minor + 1, patch: 0, prerelease: [0] };
      return [{ op: '>=', version: versionOf(partial) }, { op: '<', version: upper }];
    }
    case '^': {
      let upper;
      if (partial.major > 0) upper = { major: partial.major + 1, minor: 0, patch: 0, prerelease: [0] };
      else if (partial.minor === undefined) upper = { major: 1, minor: 0, patch: 0, prerelease: [0] };
      else if (partial.minor > 0) upper = { major: 0, minor: partial.minor + 1, patch: 0, prerelease: [0] };
      else if (partial.patch === undefined) upper = { major: 0, minor: 1, patch: 0, prerelease: [0] };
      else upper = { major: 0, minor: 0, patch: partial.patch + 1, prerelease: [0] };
      return [{ op: '>=', version: versionOf(partial) }, { op: '<', version: upper }];
    }
    default:
      return null;
  }
}

function expandHyphen(lowerText, upperText) {
  const lo = parsePartial(lowerText);
  const hi = parsePartial(upperText);
  if (!lo || !hi) return null;
  const parts = [];
  if (!lo.any) parts.push({ op: '>=', version: versionOf(lo) });
  if (!hi.any) {
    if (isFull(hi)) parts.push({ op: '<=', version: versionOf(hi) });
    else parts.push({ op: '<', version: nextBoundary(hi) });
  }
  return parts.length ? parts : [{ op: '*' }];
}

function parseSet(text) {
  let source = text.trim();
  if (source === '') return [{ op: '*' }];
  const hyphen = /^(\S+)\s+-\s+(\S+)$/.exec(source);
  if (hyphen) return expandHyphen(hyphen[1], hyphen[2]);
  source = source.replace(/(>=|<=|>|<|=|\^|~)\s+/g, '$1');
  const tokens = source.split(/\s+/).filter(Boolean);
  const comparators = [];
  for (const token of tokens) {
    const expanded = expandToken(token);
    if (!expanded) return null;
    comparators.push(...expanded);
  }
  return comparators.length ? comparators : [{ op: '*' }];
}

/**
 * Test whether `version` satisfies `range` under include-prerelease semantics.
 * @returns {boolean|null} null when the version or range cannot be parsed.
 */
export function satisfies(version, range) {
  const parsed = parseVersion(version);
  if (!parsed || typeof range !== 'string') return null;
  const sets = [];
  for (const alternative of range.split('||')) {
    const set = parseSet(alternative);
    if (!set) return null;
    sets.push(set);
  }
  for (const set of sets) {
    let ok = true;
    for (const comparator of set) {
      if (comparator.op === '*') continue;
      const cmp = compareVersions(parsed, comparator.version);
      if (comparator.op === '=' && cmp !== 0) { ok = false; break; }
      if (comparator.op === '>' && !(cmp > 0)) { ok = false; break; }
      if (comparator.op === '>=' && !(cmp >= 0)) { ok = false; break; }
      if (comparator.op === '<' && !(cmp < 0)) { ok = false; break; }
      if (comparator.op === '<=' && !(cmp <= 0)) { ok = false; break; }
    }
    if (ok) return true;
  }
  return false;
}
