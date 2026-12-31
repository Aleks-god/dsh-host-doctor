import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { runDoctor, DoctorUsageError } from '../src/core/run.js';
import { formatJson, formatText, exitCodeOf } from '../src/core/report.js';
import {
  addInstalledPackage,
  cleanEnv,
  createFixture,
  createHealthyFixture,
  fixtureOptions,
  writeFile,
  writeJson,
} from './helpers.mjs';

function byId(result, id, status) {
  return result.checks.filter((check) => check.id === id && (status === undefined || check.status === status));
}

test('healthy fixture: no failures, fallback evaluator, deterministic clock', async () => {
  const fx = createHealthyFixture();
  try {
    const result = await runDoctor(fixtureOptions(fx, { now: Date.UTC(2026, 11, 31, 0, 0, 0) }));
    assert.equal(result.ok, true);
    assert.equal(result.summary.fail, 0);
    assert.equal(result.summary.warn, 0);
    assert.equal(result.exitCode, 0);
    assert.equal(result.generatedAt, '2026-12-31T00:00:00.000Z');
    assert.equal(result.environment.evaluator, 'fallback');
    assert.equal(result.environment.profile.name, 'desktop');
    assert.equal(result.environment.runtime.version, '0.4.0-rc.1');
    assert.equal(byId(result, 'profile.manifest', 'PASS').length, 1);
    assert.equal(byId(result, 'profile.dependencies', 'PASS').length, 1);
    assert.equal(byId(result, 'profile.bundles', 'PASS').length, 1);
    assert.equal(byId(result, 'compat.good-plugin', 'PASS').length, 1);
    assert.equal(byId(result, 'compat.local-plugin', 'PASS').length, 1);
    assert.equal(byId(result, 'live.status', 'INFO').length, 1);
    assert.equal(byId(result, 'sessions.store', 'PASS').length, 1);
    assert.equal(byId(result, 'host.node', 'PASS').length, 1);
    for (const section of ['host', 'profile', 'compatibility', 'live', 'filesystem', 'sessions']) {
      assert.ok(result.checks.some((check) => check.section === section), `section ${section} present`);
    }
    // Every check object has the stable shape.
    for (const check of result.checks) {
      assert.equal(typeof check.id, 'string');
      assert.equal(typeof check.title, 'string');
      assert.equal(typeof check.message, 'string');
      assert.ok(['PASS', 'WARN', 'FAIL', 'INFO'].includes(check.status));
    }
  } finally {
    fx.cleanup();
  }
});

test('problem fixture: missing dependency, incompatible plugin, exemption, link target, YAML tab, duplicates', async () => {
  const fx = createFixture();
  try {
    addInstalledPackage(fx.profileDir, { name: 'good-plugin', version: '1.0.0', engines: { dsh: '^0.4.0-rc.1' } });
    addInstalledPackage(fx.profileDir, { name: 'incompatible', version: '2.0.0', engines: { dsh: '^0.3.0' } });
    addInstalledPackage(fx.profileDir, { name: 'exempted', version: '1.5.0', engines: { dsh: '^0.3.0' } });
    addInstalledPackage(fx.profileDir, {
      name: 'old-plugin',
      version: '0.3.0',
      peerDependencies: { '@deepseek-ai/dsh-tools': '^0.1.0-rc.6', '@deepseek-ai/cordis': '~4.3.0' },
    });
    addInstalledPackage(fx.profileDir, { name: 'brokenlink', version: '1.0.0', engines: { dsh: '^0.4.0-rc.1' } });
    writeFile(path.join(fx.profileDir, 'cordis.patch.yml'), '- insert:\n\t- id: bad\n');
    writeJson(path.join(fx.profileDir, 'compatibility.json'), { 'exempted@1.5.0': ['0.4.0-rc.1'] });
    writeJson(path.join(fx.profileDir, 'package.json'), {
      name: 'dsh-profile-desktop',
      dependencies: {
        'good-plugin': '^1.0.0',
        incompatible: '^2.0.0',
        exempted: '^1.5.0',
        'old-plugin': '^0.3.0',
        missing: '^1.0.0',
        brokenlink: 'link:../does-not-exist',
      },
      dsh: { profile: { bundles: ['good-plugin', 'good-plugin', 'missing'] } },
    });
    const result = await runDoctor(fixtureOptions(fx));
    assert.equal(result.ok, false);
    assert.equal(result.exitCode, 1);
    assert.equal(exitCodeOf(result), 1);
    assert.equal(byId(result, 'profile.dep.missing', 'FAIL').length, 1);
    assert.equal(byId(result, 'profile.dep.brokenlink', 'FAIL').length, 1);
    assert.equal(byId(result, 'compat.incompatible', 'FAIL').length, 1);
    assert.equal(byId(result, 'compat.old-plugin', 'FAIL').length, 1);
    assert.equal(byId(result, 'compat.good-plugin', 'PASS').length, 1);
    assert.equal(byId(result, 'compat.exempted', 'WARN').length, 1);
    assert.equal(byId(result, 'profile.patch', 'WARN').length, 1);
    assert.equal(byId(result, 'profile.lockfile', 'WARN').length, 1);
    assert.equal(byId(result, 'profile.bundles', 'WARN').length, 1);
    assert.equal(byId(result, 'profile.bundles', 'WARN')[0].message.includes('good-plugin'), true);
    const oldPluginFail = byId(result, 'compat.old-plugin', 'FAIL')[0];
    assert.match(oldPluginFail.message, /@deepseek-ai\/dsh-tools=\^0\.1\.0-rc\.6/);
    assert.equal(sum(result) , result.checks.length);
    // JSON round trip and text rendering.
    const json = formatJson(result);
    assert.deepEqual(JSON.parse(json).summary, result.summary);
    const text = formatText(result, { color: false });
    assert.match(text, /RESULT: PROBLEMS/);
    assert.match(text, /\[FAIL\] compat\.incompatible/);
    assert.doesNotMatch(text, /\x1b\[/);
  } finally {
    fx.cleanup();
  }
});

function sum(result) {
  return result.summary.pass + result.summary.warn + result.summary.fail + result.summary.info;
}

test('sections filter and unknown sections', async () => {
  const fx = createHealthyFixture();
  try {
    const onlyHost = await runDoctor(fixtureOptions(fx, { sections: ['host'] }));
    assert.deepEqual([...new Set(onlyHost.checks.map((check) => check.section))], ['host']);
    assert.deepEqual(onlyHost.sections, ['host']);
    await assert.rejects(() => runDoctor(fixtureOptions(fx, { sections: ['host', 'nope'] })), DoctorUsageError);
  } finally {
    fx.cleanup();
  }
});

test('unresolvable profile is reported, not thrown', async () => {
  const fx = createFixture();
  try {
    const result = await runDoctor({ home: fx.home, profile: 'no-such-profile', workspace: fx.workspace, installDir: fx.installDir, env: cleanEnv() });
    assert.equal(result.ok, false);
    assert.equal(byId(result, 'profile.manifest', 'FAIL').length, 1);
  } finally {
    fx.cleanup();
  }
});

test('profile auto-detection prefers desktop and env override', async () => {
  const fx = createHealthyFixture();
  try {
    const auto = await runDoctor({ home: fx.home, profile: undefined, workspace: fx.workspace, installDir: fx.installDir, env: cleanEnv() });
    assert.equal(auto.environment.profile.name, 'desktop');
    assert.equal(auto.environment.profile.source, 'auto');
    const fromEnv = await runDoctor({
      home: fx.home,
      workspace: fx.workspace,
      installDir: fx.installDir,
      env: cleanEnv({ DSH_PROFILE_DIR: fx.profileDir, DSH_PROFILE: 'desktop' }),
    });
    assert.equal(fromEnv.environment.profile.source, 'env');
    assert.equal(fromEnv.environment.profile.dir, fx.profileDir);
  } finally {
    fx.cleanup();
  }
});

test('runtime unknown: compatibility skipped with a warning, no failure', async () => {
  const fx = createHealthyFixture();
  try {
    fs.rmSync(fx.installDir, { recursive: true, force: true });
    const result = await runDoctor({ home: fx.home, profile: 'desktop', workspace: fx.workspace, env: cleanEnv() });
    assert.equal(result.environment.runtime.version, null);
    assert.equal(byId(result, 'compat.audit', 'WARN').length, 1);
    assert.equal(result.summary.fail, 0);
    assert.equal(result.ok, true);
  } finally {
    fx.cleanup();
  }
});

test('corrupt profile package.json and corrupt compatibility.json', async () => {
  const fx = createFixture();
  try {
    writeFile(path.join(fx.profileDir, 'package.json'), '{ not json');
    writeFile(path.join(fx.profileDir, 'compatibility.json'), '{ broken');
    const result = await runDoctor(fixtureOptions(fx));
    assert.equal(byId(result, 'profile.manifest', 'FAIL').length, 1);
    assert.equal(result.ok, false);
  } finally {
    fx.cleanup();
  }
});
