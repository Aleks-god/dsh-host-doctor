import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { runDoctorWithRepair, planRepairs } from '../src/core/repair.js';
import { buildState } from '../src/core/state.js';
import { formatText, formatMarkdown, formatJson } from '../src/core/report.js';
import { addInstalledPackage, cleanEnv, createHealthyFixture, fixtureOptions, writeFile, writeJson } from './helpers.mjs';

const NOW = Date.UTC(2026, 11, 31, 6, 0, 0);
const PLAN_IDS = [
  'bundles.dedupe',
  'bundles.remove-nonstring',
  'bundles.disable-broken',
  'bundles.remove-unknown',
  'exemptions.fix-malformed',
  'exemptions.remove-stale',
  'sessions.quarantine-tmp',
  'sessions.quarantine-empty',
];

function repairableFixture() {
  const fx = createHealthyFixture();
  addInstalledPackage(fx.profileDir, { name: 'broken-bundle', version: '1.0.0', engines: { dsh: '^0.4.0-rc.1' } });
  const manifestPath = path.join(fx.profileDir, 'package.json');
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  manifest.dependencies['broken-bundle'] = '^1.0.0';
  manifest.dsh.profile.bundles = ['good-plugin', 'good-plugin', 'local-plugin', 'broken-bundle', 'ghost-bundle', 42];
  fs.writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
  const compatPath = path.join(fx.profileDir, 'compatibility.json');
  writeJson(compatPath, {
    'good-plugin@1.0.0': ['0.4.0-rc.1'],
    'ghost-bundle@9.9.9': ['0.4.0-rc.1'],
    'broken-bundle@1.0.0': ['0.4.0-rc.1', 42],
  });
  const tmpFile = path.join(fx.home, 'sessions', '--project--', 'session-0001', 'part.tmp');
  writeFile(tmpFile, 'partial');
  const emptyFile = path.join(fx.home, 'sessions', '--project--', 'session-0002', 'session.v4.jsonl.zstd');
  writeFile(emptyFile, '');
  return {
    fx,
    manifestPath,
    compatPath,
    tmpFile,
    emptyFile,
    keepSession: path.join(fx.home, 'sessions', '--project--', 'session-0001', 'session.v4.jsonl.zstd'),
  };
}

test('planRepairs lists every safe action and never touches files', async () => {
  const { fx, manifestPath, compatPath, tmpFile, emptyFile } = repairableFixture();
  try {
    const state = buildState(fixtureOptions(fx), cleanEnv());
    const plan = planRepairs(state);
    assert.deepEqual(plan.map((item) => item.id), PLAN_IDS);
    const byId = new Map(plan.map((item) => [item.id, item]));
    assert.deepEqual(byId.get('bundles.dedupe').items, ['good-plugin']);
    assert.deepEqual(byId.get('bundles.remove-nonstring').items, ['42']);
    assert.deepEqual(byId.get('bundles.disable-broken').items, ['broken-bundle']);
    assert.deepEqual(byId.get('bundles.remove-unknown').items, ['ghost-bundle']);
    assert.deepEqual(byId.get('exemptions.fix-malformed').items, ['broken-bundle@1.0.0']);
    assert.deepEqual(byId.get('exemptions.remove-stale').items, ['ghost-bundle@9.9.9']);
    assert.deepEqual(byId.get('sessions.quarantine-tmp').items, ['sessions/--project--/session-0001/part.tmp']);
    assert.deepEqual(byId.get('sessions.quarantine-empty').items, ['sessions/--project--/session-0002/session.v4.jsonl.zstd']);

    const manifestBefore = fs.readFileSync(manifestPath, 'utf8');
    const compatBefore = fs.readFileSync(compatPath, 'utf8');
    const result = await runDoctorWithRepair({ ...fixtureOptions(fx), repair: { mode: 'plan' }, now: NOW });
    assert.equal(result.repairs.mode, 'plan');
    assert.equal(result.repairs.plan.length, PLAN_IDS.length);
    assert.equal(result.repairs.requestedOnly, null);
    assert.deepEqual(result.repairs.notApplicable, []);
    assert.equal(result.repairs.plan[0].apply, undefined, 'plan is JSON-safe');
    assert.equal(fs.readFileSync(manifestPath, 'utf8'), manifestBefore);
    assert.equal(fs.readFileSync(compatPath, 'utf8'), compatBefore);
    assert.ok(fs.existsSync(tmpFile) && fs.existsSync(emptyFile), 'session files stay in place on a plan');
    assert.equal(fs.existsSync(path.join(fx.home, 'doctor-backups')), false);
    assert.equal(fs.existsSync(path.join(fx.home, 'doctor-quarantine')), false);
    assert.equal(result.repaired, undefined);
    assert.doesNotThrow(() => JSON.parse(formatJson(result)));

    const text = formatText(result, { color: false });
    assert.match(text, /Repair plan: 8 actions available \(preview only — nothing was changed; add --apply to fix\):/);
    assert.match(text, /bundles\.dedupe — Remove duplicate bundle entries \(1\): good-plugin/);
    assert.match(text, /sessions\.quarantine-tmp — Quarantine leftover \*\.tmp files \(1\): sessions\/--project--\/session-0001\/part\.tmp/);
    assert.match(text, /Nothing|preview only/);
    const brief = formatText(result, { color: false, brief: true });
    assert.match(brief, /Repair plan: 8 actions available/);
    const md = formatMarkdown(result);
    assert.match(md, /## Repair plan/);
    assert.match(md, /- `bundles\.dedupe` — Remove duplicate bundle entries \(1\): good-plugin/);
  } finally {
    fx.cleanup();
  }
});

test('apply performs all planned repairs, writes backups, quarantines files and verifies the result', async () => {
  const { fx, manifestPath, compatPath, tmpFile, emptyFile, keepSession } = repairableFixture();
  try {
    const originalManifest = fs.readFileSync(manifestPath, 'utf8');
    const originalCompat = fs.readFileSync(compatPath, 'utf8');
    const originalTmp = fs.readFileSync(tmpFile, 'utf8');
    const result = await runDoctorWithRepair({ ...fixtureOptions(fx), repair: { mode: 'apply' }, now: NOW });

    assert.equal(result.repairs.mode, 'apply');
    assert.equal(result.repairs.plan.length, PLAN_IDS.length);
    assert.deepEqual(result.repairs.execution.results.map((row) => [row.id, row.status]), PLAN_IDS.map((id) => [id, 'applied']));
    assert.equal(result.summary.fail, 0);
    assert.equal(result.summary.warn, 0);
    assert.equal(result.ok, true);
    assert.equal(result.exitCode, 0);
    assert.equal(result.repairs.verification.ok, true);
    assert.equal(result.repairs.verification.summary.fail, 0);
    assert.deepEqual(result.repairs.verification.remainingProblems, []);

    const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
    assert.deepEqual(manifest.dsh.profile.bundles, ['good-plugin', 'local-plugin']);
    assert.equal(manifest.dependencies['broken-bundle'], '^1.0.0', 'disabling a bundle keeps the dependency declared');
    const compat = JSON.parse(fs.readFileSync(compatPath, 'utf8'));
    assert.deepEqual(compat, {
      'good-plugin@1.0.0': ['0.4.0-rc.1'],
      'broken-bundle@1.0.0': ['0.4.0-rc.1'],
    }, 'malformed value is normalized and the matching installed key is kept');

    assert.equal(fs.existsSync(tmpFile), false);
    assert.equal(fs.existsSync(emptyFile), false);
    assert.equal(fs.readFileSync(keepSession, 'utf8'), 'not-a-real-session', 'real session files are never moved');

    const backupRoot = result.repairs.execution.backupRoot;
    assert.ok(backupRoot && fs.existsSync(backupRoot));
    assert.equal(fs.readFileSync(path.join(backupRoot, 'profiles', 'desktop', 'package.json'), 'utf8'), originalManifest);
    assert.equal(fs.readFileSync(path.join(backupRoot, 'profiles', 'desktop', 'compatibility.json'), 'utf8'), originalCompat);
    assert.equal(result.repairs.execution.backups.length, 2);
    const quarantineRoot = result.repairs.execution.quarantineRoot;
    assert.ok(quarantineRoot && fs.existsSync(quarantineRoot));
    assert.equal(fs.readFileSync(path.join(quarantineRoot, 'sessions', '--project--', 'session-0001', 'part.tmp'), 'utf8'), originalTmp);
    assert.equal(fs.existsSync(path.join(quarantineRoot, 'sessions', '--project--', 'session-0002', 'session.v4.jsonl.zstd')), true);
    assert.equal(result.repairs.execution.quarantined.length, 2);

    assert.equal(result.checks.find((check) => check.id === 'sessions.tmp'), undefined);
    assert.equal(result.checks.find((check) => check.id === 'sessions.empty'), undefined);
    assert.equal(result.checks.find((check) => check.id === 'profile.dependencies').status, 'PASS');
    assert.equal(result.checks.find((check) => check.id === 'profile.bundles').status, 'PASS');

    const text = formatText(result, { color: false });
    assert.match(text, /Repair: 8 applied, 0 already clean, 0 failed/);
    assert.match(text, /\[applied\] bundles\.dedupe — Remove duplicate bundle entries \(1\)/);
    assert.match(text, /backups: .*doctor-backups.*\(2 file\(s\)\)/);
    assert.match(text, /quarantined: 2 file\(s\) in .*doctor-quarantine/);
    assert.match(text, /verified: \d+ pass, 0 warn, 0 fail, \d+ info — RESULT: OK/);
    assert.match(text, /RESULT: OK/);
    const md = formatMarkdown(result);
    assert.match(md, /## Repair results/);
    assert.match(md, /\*\*\[applied\]\*\* `bundles\.dedupe`/);
    assert.match(md, /\*\*Verification:\*\* OK/);

    // A second run finds nothing left to repair and changes nothing.
    const second = await runDoctorWithRepair({ ...fixtureOptions(fx), repair: { mode: 'apply' }, now: NOW });
    assert.deepEqual(second.repairs.plan, []);
    assert.deepEqual(second.repairs.execution.results, []);
    assert.equal(second.repairs.execution.backupRoot, null);
    assert.equal(second.repairs.execution.quarantineRoot, null);
    assert.equal(second.ok, true);
    assert.equal(fs.readFileSync(manifestPath, 'utf8'), `${JSON.stringify(manifest, null, 2)}\n`);
  } finally {
    fx.cleanup();
  }
});

test('--only limits the plan and apply; unknown ids are listed as not applicable', async () => {
  const { fx, manifestPath, compatPath, tmpFile } = repairableFixture();
  try {
    const plan = await runDoctorWithRepair({ ...fixtureOptions(fx), repair: { mode: 'plan', only: ['bundles.dedupe', 'nope.id'] }, now: NOW });
    assert.deepEqual(plan.repairs.plan.map((item) => item.id), ['bundles.dedupe']);
    assert.deepEqual(plan.repairs.notApplicable, ['nope.id']);
    assert.deepEqual(plan.repairs.requestedOnly, ['bundles.dedupe', 'nope.id']);
    assert.match(formatText(plan, { color: false }), /requested repair ids with no applicable action: nope\.id/);

    const compatBefore = fs.readFileSync(compatPath, 'utf8');
    const applied = await runDoctorWithRepair({
      ...fixtureOptions(fx),
      repair: { mode: 'apply', only: 'bundles.dedupe,nope.id' },
      now: NOW,
    });
    assert.deepEqual(applied.repairs.execution.results.map((row) => row.id), ['bundles.dedupe']);
    assert.deepEqual(applied.repairs.notApplicable, ['nope.id']);
    const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
    assert.deepEqual(manifest.dsh.profile.bundles, ['good-plugin', 'local-plugin', 'broken-bundle', 'ghost-bundle', 42]);
    assert.equal(fs.readFileSync(compatPath, 'utf8'), compatBefore, 'untouched compatibility.json');
    assert.equal(applied.repairs.execution.backups.length, 1);
    assert.equal(fs.existsSync(tmpFile), true, 'session quarantine was not selected');
    assert.ok(applied.summary.warn > 0, 'other findings remain');
    assert.equal(applied.ok, true);
    assert.equal(applied.repairs.verification.ok, true);
  } finally {
    fx.cleanup();
  }
});

test('an unrepairable missing dependency stays a failure after apply and is reported as remaining', async () => {
  const { fx, manifestPath } = repairableFixture();
  try {
    const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
    manifest.dependencies['missing-bundle'] = '^1.0.0';
    manifest.dsh.profile.bundles.push('missing-bundle');
    fs.writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
    const result = await runDoctorWithRepair({ ...fixtureOptions(fx), repair: { mode: 'apply' }, now: NOW });
    const disable = result.repairs.plan.find((item) => item.id === 'bundles.disable-broken');
    assert.deepEqual(disable.items, ['broken-bundle', 'missing-bundle']);
    assert.equal(result.ok, false);
    assert.equal(result.exitCode, 1);
    assert.equal(result.repairs.verification.ok, false);
    assert.deepEqual(result.repairs.verification.remainingProblems.map((item) => item.id), ['profile.dep.missing-bundle']);
    assert.equal(result.repairs.execution.results.every((row) => row.status === 'applied'), true);
    const after = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
    assert.equal(after.dsh.profile.bundles.includes('missing-bundle'), false);
    assert.equal(after.dependencies['missing-bundle'], '^1.0.0');
    const text = formatText(result, { color: false });
    assert.match(text, /remaining problems: profile\.dep\.missing-bundle \(FAIL\)/);
    assert.match(text, /RESULT: PROBLEMS/);
  } finally {
    fx.cleanup();
  }
});

test('an unreadable compatibility.json is reset with a backup', async () => {
  const fx = createHealthyFixture();
  try {
    const compatPath = path.join(fx.profileDir, 'compatibility.json');
    writeFile(compatPath, '{ broken json');
    const state = buildState(fixtureOptions(fx), cleanEnv());
    assert.deepEqual(planRepairs(state).map((item) => item.id), ['exemptions.reset']);
    const result = await runDoctorWithRepair({ ...fixtureOptions(fx), repair: { mode: 'apply' }, now: NOW });
    assert.equal(result.repairs.execution.results.length, 1);
    assert.equal(result.repairs.execution.results[0].status, 'applied');
    assert.deepEqual(JSON.parse(fs.readFileSync(compatPath, 'utf8')), {});
    assert.equal(fs.readFileSync(path.join(result.repairs.execution.backupRoot, 'profiles', 'desktop', 'compatibility.json'), 'utf8'), '{ broken json');
    assert.equal(result.checks.find((check) => check.id === 'profile.compatibility').status, 'PASS');
    assert.equal(result.ok, true);
  } finally {
    fx.cleanup();
  }
});

test('redact masks paths in the repair block as well', async () => {
  const { fx } = repairableFixture();
  try {
    const result = await runDoctorWithRepair({ ...fixtureOptions(fx), repair: { mode: 'apply' }, redact: true, now: NOW });
    assert.equal(result.redacted, true);
    assert.match(result.repairs.execution.backupRoot, /^<home>[\\/]doctor-backups[\\/]/);
    assert.match(result.repairs.execution.quarantineRoot, /^<home>[\\/]doctor-quarantine[\\/]/);
    const plannedTargets = result.repairs.plan.map((item) => item.target);
    assert.ok(plannedTargets.every((target) => target.startsWith('<profile>') || target.startsWith('<home>')), plannedTargets.join(', '));
    const json = formatJson(result);
    assert.equal(json.includes(fx.root), false, 'fixture root must not leak into the redacted repair report');
    assert.equal(formatMarkdown(result).includes(fx.root), false);
    assert.equal(formatText(result, { color: false }).includes(fx.root), false);
  } finally {
    fx.cleanup();
  }
});

test('invalid repair options are rejected', async () => {
  const fx = createHealthyFixture();
  try {
    await assert.rejects(() => runDoctorWithRepair({ ...fixtureOptions(fx), repair: 'destroy' }), /unknown repair mode/);
    await assert.rejects(() => runDoctorWithRepair({ ...fixtureOptions(fx), repair: { mode: 'auto' } }), /unknown repair mode/);
    await assert.rejects(() => runDoctorWithRepair({ ...fixtureOptions(fx), repair: 42 }), /repair must be/);
    const normal = await runDoctorWithRepair(fixtureOptions(fx));
    assert.equal(normal.repairs, undefined, 'without a repair option the plain diagnosis result is returned');
  } finally {
    fx.cleanup();
  }
});
