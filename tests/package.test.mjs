import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { TOOL_NAME, TOOL_VERSION } from '../src/version.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function read(rel) {
  return fs.readFileSync(path.join(ROOT, rel), 'utf8');
}

test('manifest: identity, engines, bundle patch, exports, bin', () => {
  const pkg = JSON.parse(read('package.json'));
  assert.equal(pkg.name, TOOL_NAME);
  assert.equal(pkg.name, 'dsh-host-doctor');
  assert.equal(pkg.version, TOOL_VERSION);
  assert.equal(pkg.type, 'module');
  assert.equal(pkg.engines.dsh, '^0.4.0-rc.1');
  assert.equal(pkg.dsh.bundle.patch, './cordis.patch.yml');
  assert.ok(fs.existsSync(path.join(ROOT, 'cordis.patch.yml')));
  assert.ok(pkg.exports['.'], 'runtime export');
  assert.ok(pkg.exports['./package.json'], 'package.json export for metadata fallback');
  assert.ok(pkg.exports['./locale/*.json'], 'locale export');
  assert.ok(pkg.exports['./icon'], 'icon export');
  assert.equal(pkg.peerDependenciesMeta['@deepseek-ai/dsh-tools'].optional, true);
  assert.equal(pkg.dependencies, undefined, 'zero runtime dependencies');
  assert.equal(pkg.scripts.test, 'node --test');
  const bin = read(pkg.bin['dsh-host-doctor']);
  assert.match(bin, /^#!\/usr\/bin\/env node\n/);
});

test('files list covers every runtime, display and documentation asset', () => {
  const pkg = JSON.parse(read('package.json'));
  for (const required of ['index.js', 'bin', 'src', 'cordis.patch.yml', 'locale/*.json', 'docs', 'icon.svg', 'README.md', 'LICENSE', 'CHANGELOG.md']) {
    assert.ok(pkg.files.includes(required), `files includes ${required}`);
  }
});

test('locales: plain-text meta in en and ru, detail documents exist', () => {
  for (const lang of ['en', 'ru', 'zh']) {
    const locale = JSON.parse(read(`locale/${lang}.json`));
    const meta = locale.meta;
    assert.ok(meta.title && meta.title.length > 3);
    assert.ok(meta.description && meta.description.length > 60);
    assert.doesNotMatch(meta.title, /<[a-z]/i);
    assert.doesNotMatch(meta.description, /<[a-z]/i);
    assert.match(meta.detail, /^docs\/DETAIL(\.[a-z]{2})?\.md$/);
    assert.ok(fs.existsSync(path.join(ROOT, meta.detail)), `${meta.detail} exists`);
    const detail = read(meta.detail).trim();
    const lines = detail.split(/\r?\n/).filter(Boolean);
    assert.equal(lines.length, 1, 'detail document is exactly one image line');
    assert.match(lines[0], /^!\[[^\]]+\]\(preview\.svg\)$/);
  }
});

test('icon.svg and preview.svg are self-contained and text-free', () => {
  const icon = read('icon.svg');
  assert.match(icon, /<svg[^>]*width="36"[^>]*height="36"[^>]*viewBox="0 0 36 36"/);
  assert.ok(Buffer.byteLength(icon) < 256 * 1024);
  assert.doesNotMatch(icon, /<text|<script|<style|<image|foreignObject|onload=/i);
  const preview = read('docs/preview.svg');
  assert.match(preview, /<svg[^>]*width="640"[^>]*height="360"[^>]*viewBox="0 0 640 360"/);
  assert.doesNotMatch(preview, /<text|<script|<style|<image|foreignObject|onload=/i);
  assert.ok(Buffer.byteLength(preview) < 1024 * 1024);
});

test('cordis patch inserts our row and plugin entry registers tool and command', () => {
  const patch = read('cordis.patch.yml');
  assert.match(patch, /-\s+insert:/);
  assert.match(patch, /id:\s*dsh-host-doctor/);
  assert.match(patch, /name:\s*dsh-host-doctor/);
  const entry = read('index.js');
  assert.match(entry, /ctx\.tools\.register\(defineTool\(\{/);
  assert.match(entry, /name:\s*'dsh_doctor'/);
  assert.match(entry, /ctx\.commands\.register\(\{/);
  assert.match(entry, /name:\s*'doctor'/);
});

test('required documentation files exist and are not empty', () => {
  for (const rel of ['README.md', 'README.ru.md', 'README.zh-CN.md', 'CHANGELOG.md', 'LICENSE', 'SECURITY.md', 'CONTRIBUTING.md', '.github/workflows/ci.yml', '.github/ISSUE_TEMPLATE/bug_report.md', 'docs/EXAMPLE-REPORT.md', '.gitignore']) {
    const text = read(rel);
    assert.ok(text.trim().length > 40, `${rel} has content`);
  }
  assert.match(read('LICENSE'), /^MIT License/);
});
