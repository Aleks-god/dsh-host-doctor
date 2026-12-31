import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { runDoctor } from '../src/core/run.js';
import { compareReports, baselineShapeError, formatChangesText } from '../src/core/compare.js';
import { formatText, formatMarkdown } from '../src/core/report.js';
import { addInstalledPackage, createHealthyFixture, fixtureOptions } from './helpers.mjs';

function report(checks, extra = {}) {
  return {
    generator: { name: 'dsh-host-doctor', version: '0.2.0' },
    generatedAt: '2026-12-31T00:00:00.000Z',
    checks: checks.map(([id, status]) => ({ id, status, section: 'host', title: id, message: id })),
    ...extra,
  };
}

test('compareReports classifies fixed, new, changed, added and removed checks', () => {
  const baseline = report([['a', 'PASS'], ['b', 'FAIL'], ['c', 'WARN'], ['d', 'INFO'], ['e', 'PASS'], ['f', 'FAIL'], ['x', 'INFO']]);
  const current = report([['a', 'PASS'], ['b', 'PASS'], ['c', 'FAIL'], ['d', 'INFO'], ['g', 'WARN'], ['h', 'PASS'], ['x', 'PASS']]);
  const changes = compareReports(current, baseline);
  assert.deepEqual(changes.fixed, [
    { id: 'b', from: 'FAIL', to: 'PASS' },
    { id: 'f', from: 'FAIL', to: 'removed' },
  ]);
  assert.deepEqual(changes.newProblems, [
    { id: 'g', from: null, to: 'WARN' },
  ]);
  assert.deepEqual(changes.statusChanged, [
    { id: 'c', from: 'WARN', to: 'FAIL' },
    { id: 'x', from: 'INFO', to: 'PASS' },
  ]);
  assert.deepEqual(changes.added, [{ id: 'g', status: 'WARN' }, { id: 'h', status: 'PASS' }]);
  assert.deepEqual(changes.removed, [{ id: 'e', status: 'PASS' }]);
  assert.deepEqual(changes.counts, { fixed: 2, newProblems: 1, statusChanged: 2, added: 2, removed: 1, unchanged: 2 });
  assert.equal(changes.baseline.generatedAt, '2026-12-31T00:00:00.000Z');
  assert.equal(changes.baseline.generator, 'dsh-host-doctor 0.2.0');
});

test('a severity escalation stays a problem and appears as a status change', () => {
  const changes = compareReports(report([['c', 'FAIL']]), report([['c', 'WARN']]));
  assert.equal(changes.fixed.length, 0);
  assert.equal(changes.newProblems.length, 0);
  assert.deepEqual(changes.statusChanged, [{ id: 'c', from: 'WARN', to: 'FAIL' }]);
});

test('a failing check becoming a warning is a status change, not fixed', () => {
  const changes = compareReports(report([['c', 'WARN']]), report([['c', 'FAIL']]));
  assert.equal(changes.fixed.length, 0);
  assert.equal(changes.newProblems.length, 0);
  assert.deepEqual(changes.statusChanged, [{ id: 'c', from: 'FAIL', to: 'WARN' }]);
});

test('identical reports produce zero changes', () => {
  const base = report([['a', 'PASS'], ['b', 'FAIL']]);
  const changes = compareReports(base, base);
  assert.equal(changes.fixed.length + changes.newProblems.length + changes.statusChanged.length + changes.added.length + changes.removed.length, 0);
  assert.equal(changes.counts.unchanged, 2);
  assert.match(formatChangesText(changes), /0 fixed, 0 new problems, 0 status changes, 0 added, 0 removed/);
});

test('formatChangesText lists each category', () => {
  const base = report([['b', 'FAIL'], ['f', 'FAIL'], ['e', 'PASS'], ['x', 'INFO']]);
  const current = report([['b', 'PASS'], ['g', 'WARN'], ['x', 'PASS']]);
  const text = formatChangesText(compareReports(current, base));
  assert.match(text, /^Changes since baseline \(dsh-host-doctor 0\.2\.0, 2026-12-31T00:00:00\.000Z\): 2 fixed, 1 new problem, 1 status change, 1 added, 1 removed/m);
  assert.match(text, /fixed: b \(FAIL → PASS\), f \(FAIL → removed\)/);
  assert.match(text, /new problem: g \(new → WARN\)/);
  assert.match(text, /changed: x \(INFO → PASS\)/);
  assert.match(text, /1 added/);
  assert.doesNotMatch(text, /^\s+added: /m, 'a new problem is not repeated in the added list');
  assert.match(text, /removed: e \(PASS\)/);
});

test('baselineShapeError rejects non-reports', () => {
  assert.match(baselineShapeError(null), /not a JSON object/);
  assert.match(baselineShapeError([]), /not a JSON object/);
  assert.match(baselineShapeError({}), /no checks array/);
  assert.match(baselineShapeError({ checks: [] }), /generator\.name is missing/);
  assert.equal(baselineShapeError(report([['a', 'PASS']])), null);
});

test('runDoctor attaches changes and renders them in text and markdown', async () => {
  const fx = createHealthyFixture();
  try {
    const baseline = await runDoctor(fixtureOptions(fx, { now: Date.UTC(2026, 11, 31, 0, 0, 0) }));
    fs.rmSync(path.join(fx.profileDir, 'pnpm-lock.yaml'));
    addInstalledPackage(fx.profileDir, { name: 'bad-plugin', version: '9.9.9', engines: { dsh: '^0.1.0' } });
    const manifestPath = path.join(fx.profileDir, 'package.json');
    const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
    manifest.dependencies['bad-plugin'] = '^9.9.9';
    fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2));
    const current = await runDoctor(fixtureOptions(fx, { baseline }));
    assert.ok(current.changes);
    const newIds = current.changes.newProblems.map((item) => item.id);
    assert.ok(newIds.includes('profile.lockfile'), 'new warning is reported as a new problem');
    assert.ok(newIds.includes('compat.bad-plugin'), 'new failure is reported as a new problem');
    assert.equal(current.changes.statusChanged.length, 0);
    const text = formatText(current, { color: false });
    assert.match(text, /Changes since baseline \(dsh-host-doctor /);
    assert.match(text, /new problems: .*profile\.lockfile.*compat\.bad-plugin/);
    const brief = formatText(current, { color: false, brief: true });
    assert.match(brief, /Changes since baseline/);
    assert.doesNotMatch(brief, /\[PASS\]/);
    const md = formatMarkdown(current, { brief: true });
    assert.match(md, /## Changes since baseline/);
    assert.match(md, /\*\*New problems \(/);
    assert.match(md, /## Problems/);
  } finally {
    fx.cleanup();
  }
});
