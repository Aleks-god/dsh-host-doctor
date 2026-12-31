import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { runDoctor } from '../src/core/run.js';
import { formatText, formatJson, formatMarkdown } from '../src/core/report.js';
import { redactResult, redactText } from '../src/core/redact.js';
import { addInstalledPackage, cleanEnv, createHealthyFixture, fixtureOptions, writeJson } from './helpers.mjs';

function warningFixture() {
  const fx = createHealthyFixture();
  fs.rmSync(path.join(fx.profileDir, 'pnpm-lock.yaml'));
  addInstalledPackage(fx.profileDir, { name: 'bad-plugin', version: '9.9.9', engines: { dsh: '^0.1.0' } });
  const manifestPath = path.join(fx.profileDir, 'package.json');
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  manifest.dependencies['bad-plugin'] = '^9.9.9';
  fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2));
  return fx;
}

test('brief text shows only warnings and failures and keeps the summary', async () => {
  const fx = warningFixture();
  try {
    const result = await runDoctor(fixtureOptions(fx, { now: Date.UTC(2026, 11, 31, 0, 0, 0) }));
    const full = formatText(result, { color: false });
    const brief = formatText(result, { color: false, brief: true });
    assert.match(full, /\[PASS\]/);
    assert.match(full, /\[INFO\]/);
    assert.doesNotMatch(brief, /\[PASS\]/);
    assert.doesNotMatch(brief, /\[INFO\]/);
    assert.match(brief, /\[WARN\] profile\.lockfile/);
    assert.match(brief, /\[FAIL\] compat\.bad-plugin/);
    assert.match(brief, new RegExp(`Summary: ${result.summary.pass} pass, ${result.summary.warn} warn, ${result.summary.fail} fail, ${result.summary.info} info — RESULT: PROBLEMS`));
    assert.doesNotMatch(brief, /\x1b\[/);
  } finally {
    fx.cleanup();
  }
});

test('brief text on a healthy report says so and hides passing checks', async () => {
  const fx = createHealthyFixture();
  try {
    const result = await runDoctor(fixtureOptions(fx));
    const brief = formatText(result, { color: false, brief: true });
    assert.match(brief, /No warnings or failures\./);
    assert.doesNotMatch(brief, /\[PASS\]/);
    assert.match(brief, /RESULT: OK/);
  } finally {
    fx.cleanup();
  }
});

test('markdown report has a heading, environment, sections and escaped text', async () => {
  const fx = createHealthyFixture();
  try {
    const result = await runDoctor(fixtureOptions(fx, { now: Date.UTC(2026, 11, 31, 0, 0, 0) }));
    const full = formatMarkdown(result);
    assert.match(full, /^# dsh-host-doctor \d+\.\d+\.\d+ report$/m);
    assert.match(full, /\*\*Result:\*\* OK — 0 fail, 0 warn, \d+ pass, \d+ info/);
    assert.match(full, /## host\n/);
    assert.match(full, /- \*\*\[PASS\]\*\* `host\.node` — Node version: /);
    assert.match(full, /## compatibility\n/);
    assert.match(full, /`<workspace>`|`.*workspace.*`/);
    const brief = formatMarkdown(result, { brief: true });
    assert.match(brief, /## Problems\n\nNo warnings or failures\./);
    assert.doesNotMatch(brief, /## host/);
    assert.doesNotMatch(full, /\x1b\[/);

    const custom = {
      ...result,
      checks: [{
        section: 'host',
        id: 'host.sample',
        status: 'FAIL',
        title: 'Title * with `ticks`',
        message: 'C:\\work\\a <b> | c_d `e` *x*',
        hint: 'run `pnpm install` *now*',
      }],
      redacted: true,
    };
    const md = formatMarkdown(custom);
    assert.match(md, /report \(redacted\)/);
    assert.match(md, /Title \\\* with \\`ticks\\`/);
    assert.match(md, /\\<b\\> \\| c\\_d \\`e\\` \\\*x\\\*/);
    assert.match(md, /hint: run \\`pnpm install\\` \\\*now\\\*/);
    assert.doesNotMatch(md, /<b>/);
  } finally {
    fx.cleanup();
  }
});

test('redact masks known roots, generic user directories and keeps ids stable', async () => {
  const fx = createHealthyFixture();
  try {
    const result = await runDoctor(fixtureOptions(fx, { redact: true }));
    assert.equal(result.redacted, true);
    assert.equal(result.environment.home, '<home>');
    assert.equal(result.environment.workspace, '<workspace>');
    assert.equal(result.environment.profile.dir, '<profile>');
    assert.equal(result.environment.runtime.installDir, '<install>');
    const json = formatJson(result);
    assert.equal(json.includes(fx.root), false, 'fixture root must not leak into the redacted JSON');
    assert.equal(json.includes(path.basename(fx.root)), false, 'temp directory name must not leak');
    const workspaceRow = result.checks.find((check) => check.id === 'fs.workspace');
    assert.match(workspaceRow.message, /^<workspace> \(readable\)$/);
    assert.ok(result.checks.some((check) => check.id === 'compat.good-plugin'), 'check ids are unchanged');
    assert.match(formatText(result, { color: false }).split('\n')[0], /\(redacted\)/);
    assert.match(formatMarkdown(result).split('\n')[0], /\(redacted\)/);
    assert.doesNotThrow(() => JSON.parse(json));
  } finally {
    fx.cleanup();
  }
});

test('redactText masks user names in arbitrary home-directory paths', () => {
  assert.equal(redactText('C:\\Users\\alice\\AppData\\Local\\x', {}), 'C:\\Users\\<user>\\AppData\\Local\\x');
  assert.equal(redactText('/home/alice/project/file', {}), '/home/<user>/project/file');
  assert.equal(redactText('/Users/bob/.dsh', {}), '/Users/<user>/.dsh');
  // A mapped root wins over the generic user pattern.
  assert.equal(redactText('C:\\Users\\alice\\.dsh\\profiles\\desktop', { home: 'C:\\Users\\alice\\.dsh' }), '<home>\\profiles\\desktop');
  // Case-insensitive root matching (Windows paths).
  assert.equal(redactText('c:\\users\\alice\\.dsh\\x', { home: 'C:\\Users\\alice\\.dsh' }), '<home>\\x');
  assert.equal(redactText('no paths here', {}), 'no paths here');
});

test('redactResult handles arrays and nested objects without mutating the input', () => {
  const input = {
    environment: { home: '/home/alice/.dsh', workspace: '/home/alice/work', profile: { dir: '/home/alice/.dsh/profiles/desktop' } },
    checks: [{ id: 'x', message: '/home/alice/work/a and /home/alice/.dsh/b', list: ['/home/alice/work/c'] }],
  };
  const snapshot = JSON.stringify(input);
  const out = redactResult(input);
  assert.equal(JSON.stringify(input), snapshot, 'input is not mutated');
  assert.equal(out.redacted, true);
  assert.equal(out.environment.home, '<home>');
  assert.equal(out.environment.profile.dir, '<profile>');
  assert.equal(out.checks[0].message, '<workspace>/a and <home>/b');
  assert.equal(out.checks[0].list[0], '<workspace>/c');
  assert.equal(input.redacted, undefined);
});

test('strict affects the exitCode field in the result and JSON', async () => {
  const fx = createHealthyFixture();
  try {
    fs.rmSync(path.join(fx.profileDir, 'pnpm-lock.yaml'));
    const loose = await runDoctor(fixtureOptions(fx));
    assert.equal(loose.summary.fail, 0);
    assert.ok(loose.summary.warn >= 1);
    assert.equal(loose.exitCode, 0);
    assert.equal(loose.ok, true);
    const strict = await runDoctor({ ...fixtureOptions(fx), strict: true });
    assert.equal(strict.summary.fail, 0);
    assert.equal(strict.exitCode, 1);
    assert.equal(strict.ok, true);
    assert.equal(JSON.parse(formatJson(strict)).exitCode, 1);
  } finally {
    fx.cleanup();
  }
});

test('extra profile fields from the fixture do not break JSON round trip after redaction and baseline', async () => {
  const fx = createHealthyFixture();
  try {
    writeJson(path.join(fx.profileDir, 'compatibility.json'), {});
    const baseline = await runDoctor(fixtureOptions(fx));
    const current = await runDoctor({ ...fixtureOptions(fx), baseline, redact: true });
    assert.ok(current.changes);
    assert.equal(current.changes.counts.newProblems, 0);
    assert.equal(current.redacted, true);
    const parsed = JSON.parse(formatJson(current));
    assert.equal(parsed.changes.counts.fixed, 0);
    assert.equal(parsed.environment.workspace, '<workspace>');
  } finally {
    fx.cleanup();
  }
});

test('runDoctor rejects a malformed baseline before running checks', async () => {
  const fx = createHealthyFixture();
  try {
    await assert.rejects(() => runDoctor({ ...fixtureOptions(fx), baseline: { checks: 'nope' } }), /invalid baseline report/);
    await assert.rejects(() => runDoctor({ ...fixtureOptions(fx), baseline: [] }), /invalid baseline report/);
  } finally {
    fx.cleanup();
  }
});
