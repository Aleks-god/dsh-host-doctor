import test from 'node:test';
import assert from 'node:assert/strict';
import { analyzeAcl } from '../src/core/checks/filesystem.js';
import fs from 'node:fs';
import path from 'node:path';
import { cleanEnv, createFixture } from './helpers.mjs';
import { defaultDesktopInstallDir, findElectronExecutable } from '../src/core/evaluator.js';

test('well-known AppContainer groups are not flagged', () => {
  const info = analyzeAcl('BUILTIN\\Users:(I)(F)\nS-1-15-2-1:(OI)(CI)(RX)\nS-1-15-2-2:(OI)(CI)(RX)\n');
  assert.deepEqual(info.appContainers, []);
});

test('foreign AppContainer package SIDs are flagged once', () => {
  const text = 'S-1-15-2-195310350-2472227372-245372993-1920233719-3030646556-1234567890-1234567890:(OI)(CI)(RX)\n'
    + 'S-1-15-2-195310350-2472227372-245372993-1920233719-3030646556-1234567890-1234567890:(OI)(CI)(F)\n';
  const info = analyzeAcl(text);
  assert.equal(info.appContainers.length, 1);
  assert.match(info.appContainers[0], /^S-1-15-2-195310350-/);
});

test('DSH sandbox grants and deny ACEs are counted informationally', () => {
  const info = analyzeAcl('C:\\work user:(CI)(DENY)(DC)\nS-1-4-41053514-378890558:(OI)(CI)(W,D,DC)\n');
  assert.equal(info.sandboxGrants, 1);
  assert.equal(info.denies, 1);
  assert.deepEqual(info.appContainers, []);
});

test('defaultDesktopInstallDir discovers a default Windows Desktop layout', () => {
  const fx = createFixture();
  try {
    const localAppData = path.join(fx.root, 'LocalAppData');
    const resources = path.join(localAppData, 'Programs', 'DeepSeek Harness', 'resources');
    fs.mkdirSync(resources, { recursive: true });
    fs.writeFileSync(path.join(resources, 'app.asar'), 'fake asar placeholder');
    const env = cleanEnv({ LOCALAPPDATA: localAppData });
    const found = defaultDesktopInstallDir(env, 'win32');
    assert.equal(found, path.join(resources, 'app.asar', 'dsh', 'node_modules', '@deepseek-ai', 'dsh'));
    assert.equal(defaultDesktopInstallDir(cleanEnv({ LOCALAPPDATA: path.join(fx.root, 'nowhere') }), 'win32'), null);
    // The Electron executable is inferred next to the resources directory.
    fs.writeFileSync(path.join(localAppData, 'Programs', 'DeepSeek Harness', 'DeepSeek Harness.exe'), 'placeholder');
    assert.equal(findElectronExecutable(found, cleanEnv({ LOCALAPPDATA: localAppData }), 'win32'), path.join(localAppData, 'Programs', 'DeepSeek Harness', 'DeepSeek Harness.exe'));
  } finally {
    fx.cleanup();
  }
});
