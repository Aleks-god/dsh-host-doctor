import fs from 'node:fs';
import path from 'node:path';
import { buildState } from './state.js';
import { runDoctor, DoctorUsageError } from './run.js';
import { bundleProblem, findInstallPackage } from './bundles.js';
import { scanSessions } from './sessions-scan.js';
import { readJsonFile } from './env.js';
import { errorMessage } from './util.js';
import { redactResult } from './redact.js';

/**
 * Repair engine. Diagnosis stays read-only; every action below is a curated,
 * reversible fix. Planning never mutates anything. Applying happens only when
 * the caller explicitly asks for mode "apply"; profile files are backed up to
 * <home>/doctor-backups/<stamp>/ before an edit and session files are moved to
 * <home>/doctor-quarantine/<stamp>/ instead of being deleted.
 */

export const REPAIR_MODES = ['plan', 'apply'];

export const REPAIR_IDS = [
  'bundles.dedupe',
  'bundles.remove-nonstring',
  'bundles.disable-broken',
  'bundles.remove-unknown',
  'exemptions.fix-malformed',
  'exemptions.remove-stale',
  'exemptions.reset',
  'sessions.quarantine-tmp',
  'sessions.quarantine-empty',
];

function normalizeOnly(only) {
  if (only === undefined || only === null) return null;
  const raw = Array.isArray(only) ? only : String(only).split(/[\s,]+/);
  const ids = [...new Set(raw.map((item) => String(item).trim()).filter(Boolean))];
  return ids.length > 0 ? ids : null;
}

function makeAction(id, title, target, reason, items, apply) {
  const list = items.map((item) => String(item));
  return { id, title, target, reason, items: list, count: list.length, apply };
}

function atomicWriteJson(file, value) {
  const text = `${JSON.stringify(value, null, 2)}\n`;
  const tmp = `${file}.doctor-tmp-${process.pid}-${Date.now().toString(36)}`;
  fs.writeFileSync(tmp, text);
  try {
    fs.renameSync(tmp, file);
  } catch (error) {
    try {
      fs.unlinkSync(tmp);
    } catch {
      // nothing left to clean up
    }
    throw error;
  }
}

/**
 * Build the list of safe repairs available for the current environment.
 * Each action carries a closure; use describeActions() for JSON output.
 */
export function planRepairs(state) {
  const actions = [];
  const home = state.env.home;
  const profileDir = state.env.profile ? state.env.profile.profileDir : null;
  const profileManifest = state.profileManifest;
  const manifestPath = profileDir ? path.join(profileDir, 'package.json') : null;

  if (manifestPath && profileManifest && fs.existsSync(manifestPath)) {
    const applyBundles = (title, filter, items) => makeAction(
      filter.id,
      title,
      manifestPath,
      filter.reason,
      items,
      (ctx) => {
        const read = readJsonFile(manifestPath);
        if (!read.ok || !read.value || typeof read.value !== 'object') {
          return { changed: false, error: `cannot read profile manifest: ${read.ok ? 'not a JSON object' : read.message}` };
        }
        const bundles = read.value.dsh && read.value.dsh.profile ? read.value.dsh.profile.bundles : undefined;
        if (!Array.isArray(bundles)) return { changed: false, reason: 'dsh.profile.bundles is no longer an array' };
        const next = filter.transform(bundles);
        if (next.length === bundles.length) return { changed: false, reason: 'nothing left to remove' };
        const backup = ctx.backupFile(manifestPath);
        read.value.dsh.profile.bundles = next;
        ctx.writeJson(manifestPath, read.value);
        return { changed: true, backup };
      },
    );

    const rawBundles = profileManifest.dsh && profileManifest.dsh.profile ? profileManifest.dsh.profile.bundles : undefined;
    if (Array.isArray(rawBundles)) {
      const names = rawBundles.filter((item) => typeof item === 'string');
      const duplicates = [...new Set(names.filter((name, index) => names.indexOf(name) !== index))];
      if (duplicates.length > 0) {
        actions.push(applyBundles(
          'Remove duplicate bundle entries',
          {
            id: 'bundles.dedupe',
            reason: 'dsh.profile.bundles lists the same package more than once',
            transform: (bundles) => {
              const seen = new Set();
              return bundles.filter((item) => {
                if (typeof item !== 'string') return true;
                if (seen.has(item)) return false;
                seen.add(item);
                return true;
              });
            },
          },
          duplicates,
        ));
      }
      const nonStrings = rawBundles.filter((item) => typeof item !== 'string');
      if (nonStrings.length > 0) {
        actions.push(applyBundles(
          'Remove non-string bundle entries',
          {
            id: 'bundles.remove-nonstring',
            reason: 'dsh.profile.bundles contains entries that are not package names',
            transform: (bundles) => bundles.filter((item) => typeof item === 'string'),
          },
          nonStrings.map((item) => JSON.stringify(item) ?? String(item)),
        ));
      }
      const depByName = new Map(state.packages.map((pkg) => [pkg.name, pkg]));
      const uniqueNames = [...new Set(names)];
      const broken = uniqueNames.filter((name) => depByName.has(name) && bundleProblem(depByName.get(name)) !== null);
      if (broken.length > 0) {
        const brokenSet = new Set(broken);
        actions.push(applyBundles(
          'Disable broken bundle entries',
          {
            id: 'bundles.disable-broken',
            reason: 'enabled bundles the profile cannot load (missing package, no dsh.bundle manifest, or a missing patch file); the package stays declared, only the bundle entry is removed',
            transform: (bundles) => bundles.filter((item) => typeof item !== 'string' || !brokenSet.has(item)),
          },
          broken,
        ));
      }
      if (state.env.installManifest && state.env.installDir) {
        const unknown = uniqueNames.filter((name) => !depByName.has(name) && !findInstallPackage(state.env.installDir, name));
        if (unknown.length > 0) {
          const unknownSet = new Set(unknown);
          actions.push(applyBundles(
            'Remove unknown bundle entries',
            {
              id: 'bundles.remove-unknown',
              reason: 'enabled bundle names that neither a profile dependency nor the DSH installation provides',
              transform: (bundles) => bundles.filter((item) => typeof item !== 'string' || !unknownSet.has(item)),
            },
            unknown,
          ));
        }
      }
    }
  }

  if (profileDir && state.exemptionsFileExists) {
    const file = path.join(profileDir, 'compatibility.json');
    if (state.exemptionsError) {
      actions.push(makeAction(
        'exemptions.reset',
        'Reset unreadable compatibility.json',
        file,
        `compatibility.json could not be read (${state.exemptionsError}); resetting it to {} drops all exemptions`,
        [file],
        (ctx) => {
          const backup = ctx.backupFile(file);
          ctx.writeJson(file, {});
          return { changed: true, backup };
        },
      ));
    } else {
      const exemptions = state.exemptions || {};
      const keys = Object.keys(exemptions);
      const installedKeys = new Set(state.packages.filter((pkg) => pkg.manifest).map((pkg) => `${pkg.manifest.name || pkg.name}@${pkg.manifest.version}`));
      const malformed = keys.filter((key) => !Array.isArray(exemptions[key]) || exemptions[key].some((item) => typeof item !== 'string'));
      const stale = keys.filter((key) => !installedKeys.has(key));
      if (malformed.length > 0) {
        const malformedSet = new Set(malformed);
        actions.push(makeAction(
          'exemptions.fix-malformed',
          'Normalize malformed compatibility.json exemptions',
          file,
          'entries that are not an array of runtime-version strings are repaired: non-string values are dropped and keys left without a valid version are removed',
          malformed,
          (ctx) => {
            const read = readJsonFile(file);
            if (!read.ok || !read.value || typeof read.value !== 'object' || Array.isArray(read.value)) {
              return { changed: false, error: `cannot read compatibility.json: ${read.ok ? 'not a JSON object' : read.message}` };
            }
            const touched = [];
            for (const key of Object.keys(read.value)) {
              if (!malformedSet.has(key)) continue;
              const value = read.value[key];
              if (Array.isArray(value) && value.every((item) => typeof item === 'string')) continue;
              const clean = Array.isArray(value) ? [...new Set(value.filter((item) => typeof item === 'string'))] : [];
              if (clean.length > 0) read.value[key] = clean;
              else delete read.value[key];
              touched.push(key);
            }
            if (touched.length === 0) return { changed: false, reason: 'exemptions are already well-formed' };
            const backup = ctx.backupFile(file);
            ctx.writeJson(file, read.value);
            return { changed: true, backup, items: touched };
          },
        ));
      }
      if (stale.length > 0) {
        const staleSet = new Set(stale);
        actions.push(makeAction(
          'exemptions.remove-stale',
          'Remove stale compatibility.json exemptions',
          file,
          'exemption entries that match no installed package (name@version)',
          stale,
          (ctx) => {
            const read = readJsonFile(file);
            if (!read.ok || !read.value || typeof read.value !== 'object' || Array.isArray(read.value)) {
              return { changed: false, error: `cannot read compatibility.json: ${read.ok ? 'not a JSON object' : read.message}` };
            }
            const removed = Object.keys(read.value).filter((key) => staleSet.has(key));
            if (removed.length === 0) return { changed: false, reason: 'stale entries are already gone' };
            for (const key of removed) delete read.value[key];
            const backup = ctx.backupFile(file);
            ctx.writeJson(file, read.value);
            return { changed: true, backup, items: removed };
          },
        ));
      }
    }
  }

  const scan = scanSessions(home);
  if (scan.exists && !scan.rootError) {
    const relative = (file) => path.relative(home, file).split(path.sep).join('/');
    const quarantine = (files) => (ctx) => {
      const moved = [];
      const errors = [];
      for (const file of files) {
        try {
          moved.push(relative(ctx.moveToQuarantine(file)));
        } catch (error) {
          errors.push(`${relative(file)}: ${errorMessage(error)}`);
        }
      }
      return {
        changed: moved.length > 0,
        items: moved.length > 0 ? moved : undefined,
        ...(errors.length > 0 ? { error: `could not move ${errors.length} file(s): ${errors.join('; ')}` } : {}),
        ...(moved.length === 0 && errors.length > 0 ? { reason: undefined } : {}),
      };
    };
    if (scan.tmpFiles.length > 0) {
      actions.push(makeAction(
        'sessions.quarantine-tmp',
        'Quarantine leftover *.tmp files',
        scan.dir,
        'leftover temporary files in the session store; files are moved to <home>/doctor-quarantine/<stamp>/, not deleted',
        scan.tmpFiles.map(relative),
        quarantine(scan.tmpFiles),
      ));
    }
    if (scan.emptyFiles.length > 0) {
      actions.push(makeAction(
        'sessions.quarantine-empty',
        'Quarantine zero-byte session files',
        scan.dir,
        'zero-byte *.jsonl.zstd session files; files are moved to <home>/doctor-quarantine/<stamp>/, not deleted',
        scan.emptyFiles.map(relative),
        quarantine(scan.emptyFiles),
      ));
    }
  }
  return actions;
}

/** JSON-safe description of planned actions (strips closures). */
export function describeActions(actions) {
  return actions.map((item) => ({
    id: item.id,
    title: item.title,
    target: item.target,
    reason: item.reason,
    items: [...item.items],
    count: item.count,
  }));
}

function uniqueStamp(home, now) {
  const base = new Date(now !== undefined ? now : Date.now()).toISOString().replace(/[-:]/g, '').replace(/\.(\d{3})Z$/, '$1Z');
  let candidate = base;
  let n = 1;
  while (fs.existsSync(path.join(home, 'doctor-backups', candidate)) || fs.existsSync(path.join(home, 'doctor-quarantine', candidate))) {
    candidate = `${base}-${n}`;
    n += 1;
  }
  return candidate;
}

/** Apply the given actions. Returns a JSON-safe execution record. */
export function applyRepairs(actions, { home, now } = {}) {
  const stamp = uniqueStamp(home, now);
  const backupRoot = path.join(home, 'doctor-backups', stamp);
  const quarantineRoot = path.join(home, 'doctor-quarantine', stamp);
  const backups = new Map();
  const quarantined = [];
  let backupUsed = false;
  let quarantineUsed = false;

  const ctx = {
    stamp,
    home,
    backupRoot,
    quarantineRoot,
    backupFile(file) {
      const key = path.resolve(file);
      if (backups.has(key)) return backups.get(key);
      let rel = path.relative(home, key);
      if (!rel || rel.startsWith('..') || path.isAbsolute(rel)) rel = path.join('_external', key.replace(/[\\/]+/g, path.sep));
      rel = rel.replace(/:/g, '_');
      const dest = path.join(backupRoot, rel);
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      fs.copyFileSync(key, dest);
      backups.set(key, dest);
      backupUsed = true;
      return dest;
    },
    writeJson(file, value) {
      atomicWriteJson(file, value);
    },
    moveToQuarantine(file) {
      const key = path.resolve(file);
      let rel = path.relative(home, key);
      if (!rel || rel.startsWith('..') || path.isAbsolute(rel)) rel = path.join('_external', key.replace(/[\\/]+/g, path.sep));
      rel = rel.replace(/:/g, '_');
      let dest = path.join(quarantineRoot, rel);
      let n = 1;
      while (fs.existsSync(dest)) {
        dest = path.join(quarantineRoot, `${rel}-${n}`);
        n += 1;
      }
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      try {
        fs.renameSync(key, dest);
      } catch (error) {
        if (error && error.code === 'EXDEV') {
          fs.copyFileSync(key, dest);
          fs.unlinkSync(key);
        } else {
          throw error;
        }
      }
      quarantineUsed = true;
      quarantined.push(dest);
      return dest;
    },
  };

  const results = [];
  for (const item of actions) {
    try {
      const out = item.apply(ctx) || {};
      const items = out.items !== undefined ? out.items : item.items;
      const entry = { id: item.id, title: item.title, changed: Boolean(out.changed), items: [...items], count: items.length };
      if (out.backup) entry.backup = out.backup;
      if (out.error) entry.error = String(out.error);
      if (!out.changed && out.reason) entry.reason = String(out.reason);
      entry.status = out.changed ? 'applied' : (out.error ? 'error' : 'unchanged');
      results.push(entry);
    } catch (error) {
      results.push({ id: item.id, title: item.title, status: 'error', changed: false, items: [...item.items], count: item.count, error: errorMessage(error) });
    }
  }
  return {
    stamp,
    backupRoot: backupUsed ? backupRoot : null,
    quarantineRoot: quarantineUsed ? quarantineRoot : null,
    backups: [...backups.values()],
    quarantined: [...quarantined],
    results,
  };
}

function selectActions(actions, only) {
  const requested = normalizeOnly(only);
  if (!requested) return { actions, notApplicable: [], only: null };
  const available = new Set(actions.map((item) => item.id));
  const picked = actions.filter((item) => requested.includes(item.id));
  return { actions: picked, notApplicable: requested.filter((id) => !available.has(id)), only: requested };
}

function normalizeRepairOption(repair) {
  if (repair === undefined || repair === null || repair === false) return null;
  if (typeof repair === 'string') {
    const mode = repair.toLowerCase();
    if (!REPAIR_MODES.includes(mode)) throw new DoctorUsageError(`unknown repair mode: ${repair}; valid modes: ${REPAIR_MODES.join(', ')}`);
    return { mode, only: null };
  }
  if (typeof repair === 'object' && !Array.isArray(repair)) {
    const mode = repair.mode === undefined ? 'plan' : String(repair.mode).toLowerCase();
    if (!REPAIR_MODES.includes(mode)) throw new DoctorUsageError(`unknown repair mode: ${repair.mode}; valid modes: ${REPAIR_MODES.join(', ')}`);
    return { mode, only: normalizeOnly(repair.only) };
  }
  throw new DoctorUsageError('repair must be "plan", "apply" or { mode, only }');
}

/**
 * Run diagnostics and, when requested, a repair plan or a repair apply followed
 * by a fresh verification run. Without options.repair this is runDoctor().
 */
export async function runDoctorWithRepair(options = {}) {
  const spec = normalizeRepairOption(options.repair);
  if (!spec) return runDoctor(options);
  const env = options.env || process.env;
  const state = buildState(options, env);
  const allActions = planRepairs(state);
  const selected = selectActions(allActions, spec.only);

  if (spec.mode === 'plan') {
    const result = await runDoctor({ ...options, repair: undefined });
    result.repairs = {
      mode: 'plan',
      requestedOnly: selected.only,
      plan: describeActions(selected.actions),
      notApplicable: selected.notApplicable,
    };
    return options.redact ? redactResult(result) : result;
  }

  const execution = applyRepairs(selected.actions, { home: state.env.home, now: options.now });
  const after = await runDoctor({ ...options, repair: undefined, redact: false });
  after.repairs = {
    mode: 'apply',
    requestedOnly: selected.only,
    plan: describeActions(allActions),
    notApplicable: selected.notApplicable,
    execution,
    verification: {
      ok: after.ok,
      exitCode: after.exitCode,
      summary: after.summary,
      remainingProblems: after.checks
        .filter((check) => check.status === 'FAIL' || check.status === 'WARN')
        .map((check) => ({ id: check.id, status: check.status, title: check.title })),
    },
  };
  return options.redact ? redactResult(after) : after;
}
