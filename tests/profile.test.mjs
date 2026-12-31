import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { runDoctor } from '../src/core/run.js';
import { createHealthyFixture, fixtureOptions, writeFile, writeJson } from './helpers.mjs';

function byId(result, id, status) {
  return result.checks.filter((check) => check.id === id && (status === undefined || check.status === status));
}

function editJson(file, mutate) {
  const value = JSON.parse(fs.readFileSync(file, 'utf8'));
  mutate(value);
  fs.writeFileSync(file, `${JSON.stringify(value, null, 2)}\n`);
}

test('installed version that does not satisfy the declared range is a warning; link specs are skipped', async () => {
  const fx = createHealthyFixture();
  try {
    editJson(path.join(fx.profileDir, 'package.json'), (manifest) => {
      manifest.dependencies['good-plugin'] = '^2.0.0';
    });
    const result = await runDoctor(fixtureOptions(fx, { sections: ['profile'] }));
    const drift = byId(result, 'profile.dep.good-plugin', 'WARN');
    assert.equal(drift.length, 1);
    assert.match(drift[0].message, /declared \^2\.0\.0 but installed 1\.0\.0 does not satisfy that range/);
    assert.match(drift[0].hint, /Reinstall good-plugin/);
    assert.equal(byId(result, 'profile.dep.local-plugin').length, 0, 'link: spec is not a semver range');
    assert.equal(byId(result, 'profile.dependencies', 'INFO').length, 1);
    // A matching range stays silent.
    editJson(path.join(fx.profileDir, 'package.json'), (manifest) => {
      manifest.dependencies['good-plugin'] = '^1.0.0';
    });
    const clean = await runDoctor(fixtureOptions(fx, { sections: ['profile'] }));
    assert.equal(byId(clean, 'profile.dep.good-plugin').length, 0);
    assert.equal(byId(clean, 'profile.dependencies', 'PASS').length, 1);
  } finally {
    fx.cleanup();
  }
});

test('missing bundle patch fails when the bundle is enabled and warns when it is not', async () => {
  const fx = createHealthyFixture();
  try {
    fs.rmSync(path.join(fx.profileDir, 'node_modules', 'good-plugin', 'cordis.patch.yml'));
    const enabled = await runDoctor(fixtureOptions(fx, { sections: ['profile'] }));
    const failing = byId(enabled, 'profile.bundle.good-plugin', 'FAIL');
    assert.equal(failing.length, 1);
    assert.match(failing[0].message, /missing file: \.\/cordis\.patch\.yml/);
    assert.match(failing[0].hint, /The bundle is enabled/);
    assert.equal(enabled.ok, false);

    editJson(path.join(fx.profileDir, 'package.json'), (manifest) => {
      manifest.dsh.profile.bundles = manifest.dsh.profile.bundles.filter((name) => name !== 'good-plugin');
    });
    const disabled = await runDoctor(fixtureOptions(fx, { sections: ['profile'] }));
    const warning = byId(disabled, 'profile.bundle.good-plugin', 'WARN');
    assert.equal(warning.length, 1);
    assert.match(warning[0].message, /missing file: \.\/cordis\.patch\.yml/);
    assert.match(warning[0].hint, /Reinstall or update this plugin/);
  } finally {
    fx.cleanup();
  }
});

test('every patch file of an array dsh.bundle.patch is checked', async () => {
  const fx = createHealthyFixture();
  try {
    const dir = path.join(fx.profileDir, 'node_modules', 'local-plugin');
    editJson(path.join(dir, 'package.json'), (manifest) => {
      manifest.dsh = { bundle: { patch: ['./cordis.patch.yml', './extra.patch.yml'] } };
    });
    writeFile(path.join(dir, 'extra.patch.yml'), '- insert: []\n');
    const complete = await runDoctor(fixtureOptions(fx, { sections: ['profile'] }));
    assert.equal(byId(complete, 'profile.bundle.local-plugin').length, 0);
    assert.equal(byId(complete, 'profile.bundles', 'PASS').length, 1);

    fs.rmSync(path.join(dir, 'extra.patch.yml'));
    const broken = await runDoctor(fixtureOptions(fx, { sections: ['profile'] }));
    const row = byId(broken, 'profile.bundle.local-plugin', 'FAIL')[0];
    assert.ok(row, 'missing second patch file is a failure');
    assert.match(row.message, /extra\.patch\.yml/);
    assert.doesNotMatch(row.message, /cordis\.patch\.yml/);
  } finally {
    fx.cleanup();
  }
});

test('an enabled dependency without dsh.bundle manifest gets a warning', async () => {
  const fx = createHealthyFixture();
  try {
    editJson(path.join(fx.profileDir, 'node_modules', 'local-plugin', 'package.json'), (manifest) => {
      delete manifest.dsh;
    });
    const result = await runDoctor(fixtureOptions(fx, { sections: ['profile'] }));
    const row = byId(result, 'profile.bundle.local-plugin.manifest', 'WARN');
    assert.equal(row.length, 1);
    assert.match(row[0].message, /enabled in dsh\.profile\.bundles but its package has no dsh\.bundle manifest/);
    assert.equal(byId(result, 'profile.bundle.local-plugin').length, 0);
  } finally {
    fx.cleanup();
  }
});

test('enabled bundles unknown to both the profile and the DSH installation are flagged', async () => {
  const fx = createHealthyFixture();
  try {
    editJson(path.join(fx.profileDir, 'package.json'), (manifest) => {
      manifest.dsh.profile.bundles.push('ghost-bundle', 42);
    });
    const result = await runDoctor(fixtureOptions(fx, { sections: ['profile'] }));
    const unknown = byId(result, 'profile.bundles', 'WARN').find((row) => /ghost-bundle/.test(row.message));
    assert.ok(unknown, 'unknown bundle name is reported');
    assert.match(unknown.message, /not provided by any profile dependency or the DSH installation: ghost-bundle/);
    const nonString = byId(result, 'profile.bundles', 'WARN').find((row) => /non-string/.test(row.message));
    assert.ok(nonString, 'non-string bundle entry is reported');

    // A bundle package shipped next to the installation is known and accepted.
    const builtinDir = path.join(fx.installDir, 'node_modules', '@deepseek-ai', 'dsh-base');
    writeJson(path.join(builtinDir, 'package.json'), {
      name: '@deepseek-ai/dsh-base',
      version: '0.4.0-rc.1',
      dsh: { bundle: { patch: './cordis.patch.yml' } },
    });
    writeFile(path.join(builtinDir, 'cordis.patch.yml'), '- insert: []\n');
    editJson(path.join(fx.profileDir, 'package.json'), (manifest) => {
      manifest.dsh.profile.bundles = ['good-plugin', 'local-plugin', '@deepseek-ai/dsh-base'];
    });
    const known = await runDoctor(fixtureOptions(fx, { sections: ['profile'] }));
    assert.equal(byId(known, 'profile.bundles', 'WARN').length, 0);
    assert.equal(byId(known, 'profile.bundles', 'PASS').length, 1);
  } finally {
    fx.cleanup();
  }
});

test('stale and malformed version exemptions are reported', async () => {
  const fx = createHealthyFixture();
  try {
    const file = path.join(fx.profileDir, 'compatibility.json');
    writeJson(file, { 'good-plugin@1.0.0': ['0.4.0-rc.1'], 'gone@1.0.0': ['0.4.0-rc.1'] });
    const stale = await runDoctor(fixtureOptions(fx, { sections: ['profile'] }));
    const staleRow = byId(stale, 'profile.compatibility', 'INFO')[0];
    assert.ok(staleRow, 'stale exemption is informational');
    assert.match(staleRow.message, /1 stale \(no installed package matches\): gone@1\.0\.0/);
    assert.match(staleRow.hint, /Remove stale entries/);

    writeJson(file, { 'x@1.0.0': '0.4.0-rc.1' });
    const malformed = await runDoctor(fixtureOptions(fx, { sections: ['profile'] }));
    const malformedRow = byId(malformed, 'profile.compatibility', 'WARN')[0];
    assert.ok(malformedRow, 'malformed exemption is a warning');
    assert.match(malformedRow.message, /malformed entries.*x@1\.0\.0/);
  } finally {
    fx.cleanup();
  }
});

test('other profiles under the same home are mentioned but not inspected', async () => {
  const fx = createHealthyFixture();
  try {
    writeJson(path.join(fx.home, 'profiles', 'web', 'package.json'), { name: 'dsh-profile-web', private: true, dependencies: {} });
    const result = await runDoctor(fixtureOptions(fx, { sections: ['profile'] }));
    const row = byId(result, 'profile.others', 'INFO')[0];
    assert.ok(row);
    assert.match(row.message, /1 other profile found but not inspected: web/);
    assert.match(row.hint, /--profile <name>/);
    assert.equal(result.environment.profile.name, 'desktop');
    assert.equal(byId(result, 'profile.manifest', 'PASS').length, 1);
  } finally {
    fx.cleanup();
  }
});

test('an unreadable session store is a warning, not a silent empty PASS', async () => {
  const fx = createHealthyFixture();
  try {
    const dir = path.join(fx.home, 'sessions');
    fs.rmSync(dir, { recursive: true, force: true });
    writeFile(dir, 'not a directory');
    const result = await runDoctor(fixtureOptions(fx, { sections: ['sessions'] }));
    const row = byId(result, 'sessions.store', 'WARN')[0];
    assert.ok(row, 'unreadable sessions store is reported');
    assert.match(row.message, /cannot read the session store/);
    assert.equal(byId(result, 'sessions.empty').length, 0);
    assert.equal(byId(result, 'sessions.storages', 'PASS').length, 1);
  } finally {
    fx.cleanup();
  }
});

test('a malformed dependencies field is reported as a warning', async () => {
  const fx = createHealthyFixture();
  try {
    editJson(path.join(fx.profileDir, 'package.json'), (manifest) => {
      manifest.dependencies = ['good-plugin'];
    });
    const result = await runDoctor(fixtureOptions(fx, { sections: ['profile'] }));
    const row = byId(result, 'profile.dependencies', 'WARN');
    assert.equal(row.length, 1);
    assert.match(row[0].message, /"dependencies" field is not an object/);
    assert.equal(result.environment.profile.name, 'desktop');
  } finally {
    fx.cleanup();
  }
});
