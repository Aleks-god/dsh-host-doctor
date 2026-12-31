import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { addInstalledPackage, cleanEnv, createHealthyFixture } from './helpers.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const BIN = path.join(ROOT, 'bin', 'dsh-host-doctor.mjs');

function runCli(args, { cwd, env } = {}) {
  return spawnSync(process.execPath, [BIN, ...args], { cwd, env: env ?? cleanEnv(), encoding: 'utf8', timeout: 30000 });
}

function fixtureArgs(fx) {
  return ['--home', fx.home, '--profile', fx.profileName, '--install-dir', fx.installDir, '--workspace', fx.workspace];
}

test('--help and --version exit 0', () => {
  const help = runCli(['--help']);
  assert.equal(help.status, 0);
  assert.match(help.stdout, /Usage: dsh-host-doctor \[options\]/);
  assert.match(help.stdout, /Exit codes: 0 healthy/);
  const version = runCli(['--version']);
  assert.equal(version.status, 0);
  assert.match(version.stdout.trim(), /^\d+\.\d+\.\d+$/);
});

test('usage errors exit 2 with a message', () => {
  const unknown = runCli(['--definitely-unknown']);
  assert.equal(unknown.status, 2);
  assert.match(unknown.stderr, /unknown option/);
  const missingValue = runCli(['--profile']);
  assert.equal(missingValue.status, 2);
  assert.match(missingValue.stderr, /requires a value/);
  const badSection = runCli(['--sections', 'host,nope']);
  assert.equal(badSection.status, 2);
  assert.match(badSection.stderr, /unknown section/);
});

test('healthy fixture: --json prints one JSON document and exits 0', () => {
  const fx = createHealthyFixture();
  try {
    const run = runCli([...fixtureArgs(fx), '--json', '--no-color'], { cwd: fx.workspace });
    assert.equal(run.status, 0, run.stderr);
    const result = JSON.parse(run.stdout);
    assert.equal(result.schemaVersion, 1);
    assert.equal(result.generator.name, 'dsh-host-doctor');
    assert.equal(result.ok, true);
    assert.equal(result.exitCode, 0);
    assert.equal(result.summary.fail, 0);
    assert.equal(result.summary.warn, 0);
    assert.equal(result.environment.profile.name, 'desktop');
    assert.equal(result.environment.runtime.version, '0.4.0-rc.1');
    assert.equal(result.environment.evaluator, 'fallback');
    // Windows adds three Windows-only checks (win.acl.workspace, win.acl.home, win.paths).
    const minimumChecks = process.platform === 'win32' ? 20 : 17;
    assert.ok(result.checks.length >= minimumChecks, `expected at least ${minimumChecks} checks, got ${result.checks.length}`);
    assert.equal(result.summary.pass + result.summary.warn + result.summary.fail + result.summary.info, result.checks.length);
    assert.equal(run.stdout.trim().startsWith('{'), true);
  } finally {
    fx.cleanup();
  }
});

test('text report and --sections filter', () => {
  const fx = createHealthyFixture();
  try {
    const text = runCli([...fixtureArgs(fx), '--no-color'], { cwd: fx.workspace });
    assert.equal(text.status, 0, text.stderr);
    assert.match(text.stdout, /Summary: \d+ pass, 0 warn, 0 fail, \d+ info — RESULT: OK/);
    assert.doesNotMatch(text.stdout, /\x1b\[/);
    const onlyHost = runCli([...fixtureArgs(fx), '--sections', 'host', '--json'], { cwd: fx.workspace });
    assert.equal(onlyHost.status, 0);
    const result = JSON.parse(onlyHost.stdout);
    assert.deepEqual([...new Set(result.checks.map((check) => check.section))], ['host']);
    assert.deepEqual(result.sections, ['host']);
  } finally {
    fx.cleanup();
  }
});

test('warnings exit 0, and 1 with --strict; failures exit 1', () => {
  const fx = createHealthyFixture();
  try {
    fs.rmSync(path.join(fx.profileDir, 'pnpm-lock.yaml'));
    const loose = runCli([...fixtureArgs(fx), '--json'], { cwd: fx.workspace });
    assert.equal(loose.status, 0, loose.stderr);
    const looseResult = JSON.parse(loose.stdout);
    assert.equal(looseResult.summary.fail, 0);
    assert.ok(looseResult.summary.warn >= 1);
    assert.equal(looseResult.ok, true);

    const strict = runCli([...fixtureArgs(fx), '--json', '--strict'], { cwd: fx.workspace });
    assert.equal(strict.status, 1);
    assert.equal(JSON.parse(strict.stdout).summary.warn >= 1, true);

    addInstalledPackage(fx.profileDir, { name: 'bad-plugin', version: '9.9.9', engines: { dsh: '^0.1.0' } });
    const manifestPath = path.join(fx.profileDir, 'package.json');
    const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
    manifest.dependencies['bad-plugin'] = '^9.9.9';
    fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2));
    const broken = runCli([...fixtureArgs(fx), '--json'], { cwd: fx.workspace });
    assert.equal(broken.status, 1);
    const brokenResult = JSON.parse(broken.stdout);
    assert.equal(brokenResult.ok, false);
    assert.ok(brokenResult.checks.some((check) => check.id === 'compat.bad-plugin' && check.status === 'FAIL'));
  } finally {
    fx.cleanup();
  }
});

test('help lists the report modes; markdown and brief work from the CLI', () => {
  const help = runCli(['--help']);
  assert.equal(help.status, 0);
  for (const flag of ['--format <fmt>', '--markdown', '--brief', '--redact', '--baseline <file>']) {
    assert.ok(help.stdout.includes(flag), `help documents ${flag}`);
  }
  const fx = createHealthyFixture();
  try {
    const md = runCli([...fixtureArgs(fx), '--format', 'markdown', '--brief'], { cwd: fx.workspace });
    assert.equal(md.status, 0, md.stderr);
    assert.match(md.stdout, /^# dsh-host-doctor \d+\.\d+\.\d+ report/);
    assert.match(md.stdout, /\*\*Result:\*\* OK/);
    assert.match(md.stdout, /## Problems/);
    assert.match(md.stdout, /No warnings or failures\./);
    assert.doesNotMatch(md.stdout, /## host/);
    const brief = runCli([...fixtureArgs(fx), '--brief', '--no-color'], { cwd: fx.workspace });
    assert.equal(brief.status, 0, brief.stderr);
    assert.match(brief.stdout, /No warnings or failures\./);
    assert.doesNotMatch(brief.stdout, /\[PASS\]/);
    const alias = runCli([...fixtureArgs(fx), '--markdown'], { cwd: fx.workspace });
    assert.equal(alias.status, 0, alias.stderr);
    assert.match(alias.stdout, /## host/);
    const formatted = runCli([...fixtureArgs(fx), '--format', 'json'], { cwd: fx.workspace });
    assert.equal(formatted.status, 0, formatted.stderr);
    assert.equal(JSON.parse(formatted.stdout).ok, true);
    const badFormat = runCli([...fixtureArgs(fx), '--format', 'yaml'], { cwd: fx.workspace });
    assert.equal(badFormat.status, 2);
    assert.match(badFormat.stderr, /unknown format: yaml/);
  } finally {
    fx.cleanup();
  }
});

test('--redact removes fixture paths from JSON output', () => {
  const fx = createHealthyFixture();
  try {
    const run = runCli([...fixtureArgs(fx), '--json', '--redact'], { cwd: fx.workspace });
    assert.equal(run.status, 0, run.stderr);
    const result = JSON.parse(run.stdout);
    assert.equal(result.redacted, true);
    assert.equal(result.environment.workspace, '<workspace>');
    assert.equal(result.environment.home, '<home>');
    assert.equal(result.environment.profile.dir, '<profile>');
    assert.equal(run.stdout.includes(fx.root), false, 'fixture root is not present in the redacted output');
    assert.equal(run.stdout.includes(path.basename(fx.root)), false, 'temporary directory name is not present');
    const text = runCli([...fixtureArgs(fx), '--redact', '--no-color'], { cwd: fx.workspace });
    assert.equal(text.status, 0, text.stderr);
    assert.match(text.stdout.split('\n')[0], /\(redacted\)/);
    assert.equal(text.stdout.includes(fx.root), false);
  } finally {
    fx.cleanup();
  }
});

test('--strict makes the JSON exitCode field agree with the process exit code', () => {
  const fx = createHealthyFixture();
  try {
    fs.rmSync(path.join(fx.profileDir, 'pnpm-lock.yaml'));
    const loose = runCli([...fixtureArgs(fx), '--json'], { cwd: fx.workspace });
    assert.equal(loose.status, 0, loose.stderr);
    assert.equal(JSON.parse(loose.stdout).exitCode, 0);
    const strict = runCli([...fixtureArgs(fx), '--json', '--strict'], { cwd: fx.workspace });
    assert.equal(strict.status, 1, strict.stderr);
    const strictResult = JSON.parse(strict.stdout);
    assert.equal(strictResult.exitCode, 1);
    assert.equal(strictResult.summary.fail, 0);
    assert.ok(strictResult.summary.warn >= 1);
    assert.equal(strictResult.ok, true);
  } finally {
    fx.cleanup();
  }
});

test('--baseline reports what changed since a previous JSON report', () => {
  const fx = createHealthyFixture();
  try {
    const baselineFile = path.join(fx.root, 'baseline.json');
    const first = runCli([...fixtureArgs(fx), '--json'], { cwd: fx.workspace });
    assert.equal(first.status, 0, first.stderr);
    fs.writeFileSync(baselineFile, first.stdout);
    const same = runCli([...fixtureArgs(fx), '--json', '--baseline', baselineFile], { cwd: fx.workspace });
    assert.equal(same.status, 0, same.stderr);
    const sameResult = JSON.parse(same.stdout);
    assert.equal(sameResult.changes.counts.fixed, 0);
    assert.equal(sameResult.changes.counts.newProblems, 0);
    assert.equal(sameResult.changes.counts.unchanged, sameResult.checks.length);

    fs.rmSync(path.join(fx.profileDir, 'pnpm-lock.yaml'));
    const changed = runCli([...fixtureArgs(fx), '--json', '--baseline', baselineFile], { cwd: fx.workspace });
    assert.equal(changed.status, 0, changed.stderr);
    const changedResult = JSON.parse(changed.stdout);
    assert.deepEqual(changedResult.changes.newProblems.map((item) => item.id), ['profile.lockfile']);
    assert.deepEqual(changedResult.changes.newProblems[0], { id: 'profile.lockfile', from: 'PASS', to: 'WARN' });
    assert.equal(changedResult.changes.counts.newProblems, 1);
    assert.equal(changedResult.changes.counts.fixed, 0);

    const text = runCli([...fixtureArgs(fx), '--baseline', baselineFile, '--no-color'], { cwd: fx.workspace });
    assert.equal(text.status, 0, text.stderr);
    assert.match(text.stdout, /Changes since baseline \(dsh-host-doctor /);
    assert.match(text.stdout, /new problem: profile\.lockfile \(PASS → WARN\)/);
    const md = runCli([...fixtureArgs(fx), '--baseline', baselineFile, '--markdown'], { cwd: fx.workspace });
    assert.equal(md.status, 0, md.stderr);
    assert.match(md.stdout, /## Changes since baseline/);
    assert.match(md.stdout, /\*\*New problems \(1\):\*\* `profile\.lockfile`/);

    const badFile = path.join(fx.root, 'not-a-report.json');
    fs.writeFileSync(badFile, JSON.stringify({ generator: { name: 'dsh-host-doctor' }, checks: 'nope' }));
    const bad = runCli([...fixtureArgs(fx), '--baseline', badFile], { cwd: fx.workspace });
    assert.equal(bad.status, 2);
    assert.match(bad.stderr, /invalid baseline report: baseline has no checks array/);
    const missing = runCli([...fixtureArgs(fx), '--baseline', path.join(fx.root, 'missing.json')], { cwd: fx.workspace });
    assert.equal(missing.status, 2);
    assert.match(missing.stderr, /cannot read baseline report/);
    const notJson = path.join(fx.root, 'corrupt.json');
    fs.writeFileSync(notJson, '{ nope');
    const corrupt = runCli([...fixtureArgs(fx), '--baseline', notJson], { cwd: fx.workspace });
    assert.equal(corrupt.status, 2);
    assert.match(corrupt.stderr, /cannot read baseline report/);
  } finally {
    fx.cleanup();
  }
});

test('--repair previews safe fixes; --apply fixes, backs up and verifies', () => {
  const help = runCli(['--help']);
  for (const flag of ['--repair', '--apply', '--only <ids>']) assert.ok(help.stdout.includes(flag), `help documents ${flag}`);
  const fx = createHealthyFixture();
  try {
    const manifestPath = path.join(fx.profileDir, 'package.json');
    const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
    manifest.dsh.profile.bundles = ['good-plugin', 'good-plugin', 'local-plugin', 'ghost-bundle', 42];
    fs.writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
    fs.writeFileSync(path.join(fx.profileDir, 'compatibility.json'), JSON.stringify({
      'good-plugin@1.0.0': ['0.4.0-rc.1'],
      'ghost-bundle@9.9.9': ['0.4.0-rc.1'],
    }, null, 2));
    const tmpFile = path.join(fx.home, 'sessions', '--project--', 'session-0001', 'part.tmp');
    fs.writeFileSync(tmpFile, 'partial');
    const manifestBefore = fs.readFileSync(manifestPath, 'utf8');

    const plan = runCli([...fixtureArgs(fx), '--repair', '--json'], { cwd: fx.workspace });
    assert.equal(plan.status, 0, plan.stderr);
    const planResult = JSON.parse(plan.stdout);
    assert.equal(planResult.repairs.mode, 'plan');
    assert.deepEqual(planResult.repairs.plan.map((action) => action.id), [
      'bundles.dedupe',
      'bundles.remove-nonstring',
      'bundles.remove-unknown',
      'exemptions.remove-stale',
      'sessions.quarantine-tmp',
    ]);
    assert.equal(fs.readFileSync(manifestPath, 'utf8'), manifestBefore, 'plan changes nothing');
    assert.equal(fs.existsSync(tmpFile), true);
    assert.equal(fs.existsSync(path.join(fx.home, 'doctor-backups')), false);

    const planText = runCli([...fixtureArgs(fx), '--repair', '--no-color'], { cwd: fx.workspace });
    assert.equal(planText.status, 0, planText.stderr);
    assert.match(planText.stdout, /Repair plan: 5 actions available/);
    assert.match(planText.stdout, /bundles\.remove-unknown — Remove unknown bundle entries \(1\): ghost-bundle/);
    assert.equal(fs.readFileSync(manifestPath, 'utf8'), manifestBefore, 'plan text changes nothing');

    const only = runCli([...fixtureArgs(fx), '--apply', '--only', 'bundles.dedupe,ghost.id', '--json'], { cwd: fx.workspace });
    assert.equal(only.status, 0, only.stderr);
    const onlyResult = JSON.parse(only.stdout);
    assert.equal(onlyResult.repairs.mode, 'apply');
    assert.deepEqual(onlyResult.repairs.execution.results.map((row) => row.id), ['bundles.dedupe']);
    assert.deepEqual(onlyResult.repairs.notApplicable, ['ghost.id']);
    assert.equal(fs.existsSync(tmpFile), true, 'unselected quarantine did not run');
    assert.ok(onlyResult.summary.warn > 0, 'other findings remain');

    const applied = runCli([...fixtureArgs(fx), '--apply', '--json'], { cwd: fx.workspace });
    assert.equal(applied.status, 0, applied.stderr);
    const appliedResult = JSON.parse(applied.stdout);
    assert.equal(appliedResult.ok, true);
    assert.equal(appliedResult.summary.warn, 0);
    assert.equal(appliedResult.summary.fail, 0);
    assert.equal(appliedResult.repairs.verification.ok, true);
    const ids = appliedResult.repairs.execution.results.map((row) => row.id);
    assert.deepEqual(ids, ['bundles.remove-nonstring', 'bundles.remove-unknown', 'exemptions.remove-stale', 'sessions.quarantine-tmp']);
    const afterManifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
    assert.deepEqual(afterManifest.dsh.profile.bundles, ['good-plugin', 'local-plugin']);
    assert.equal(fs.existsSync(tmpFile), false);
    assert.equal(fs.existsSync(path.join(appliedResult.repairs.execution.backupRoot, 'profiles', 'desktop', 'package.json')), true);
    assert.equal(fs.existsSync(path.join(appliedResult.repairs.execution.quarantineRoot, 'sessions', '--project--', 'session-0001', 'part.tmp')), true);

    const text = runCli([...fixtureArgs(fx), '--apply', '--no-color'], { cwd: fx.workspace });
    assert.equal(text.status, 0, text.stderr);
    assert.match(text.stdout, /Repair: 0 applied, 0 already clean, 0 failed/);
    assert.match(text.stdout, /RESULT: OK/);

    const badOnly = runCli([...fixtureArgs(fx), '--only', 'bundles.dedupe'], { cwd: fx.workspace });
    assert.equal(badOnly.status, 2);
    assert.match(badOnly.stderr, /--only requires --repair or --apply/);

    const missingBaseline = runCli([...fixtureArgs(fx), '--apply', '--baseline', path.join(fx.root, 'missing.json')], { cwd: fx.workspace });
    assert.equal(missingBaseline.status, 2);
    assert.match(missingBaseline.stderr, /cannot read baseline report/);
  } finally {
    fx.cleanup();
  }
});
