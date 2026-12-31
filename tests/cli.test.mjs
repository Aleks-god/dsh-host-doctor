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
