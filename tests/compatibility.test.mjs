import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluateCompatibilityFallback, unmetRequirements } from '../src/core/compatibility.js';

const RUNTIME = '0.4.0-rc.1';

test('compatible declarations yield no issue', () => {
  assert.equal(evaluateCompatibilityFallback({ name: 'a', version: '1.0.0', engines: { dsh: '^0.4.0-rc.1' } }, RUNTIME), undefined);
  assert.equal(evaluateCompatibilityFallback({ name: 'a', version: '1.0.0', peerDependencies: { '@deepseek-ai/dsh-tools': '>=0.2.2-rc.1 <0.5.0' } }, RUNTIME), undefined);
  assert.equal(evaluateCompatibilityFallback({ name: 'a', version: '1.0.0' }, RUNTIME), undefined);
  assert.equal(evaluateCompatibilityFallback({ name: 'a', version: '1.0.0', engines: { node: '>=24' } }, RUNTIME), undefined);
});

test('engines.dsh alone decides when present (peers are ignored)', () => {
  const manifest = {
    name: 'a',
    version: '1.0.0',
    engines: { dsh: '^0.4.0-rc.1' },
    peerDependencies: { '@deepseek-ai/dsh-tools': '^0.1.0-rc.6' },
  };
  assert.equal(evaluateCompatibilityFallback(manifest, RUNTIME), undefined);
  assert.deepEqual(unmetRequirements(manifest, RUNTIME), {});
});

test('without engines.dsh every @deepseek-ai/dsh* peer must match', () => {
  const manifest = {
    name: 'old-plugin',
    version: '0.3.0',
    peerDependencies: {
      '@deepseek-ai/dsh-tools': '^0.1.0-rc.6',
      '@deepseek-ai/dsh-client-runtime': '^0.1.0-rc.6',
      '@deepseek-ai/cordis': '~4.3.0',
      react: '^18.2.0',
    },
  };
  const issue = evaluateCompatibilityFallback(manifest, RUNTIME);
  assert.ok(issue);
  assert.equal(issue.name, 'old-plugin');
  assert.equal(issue.version, '0.3.0');
  assert.equal(issue.runtimeVersion, RUNTIME);
  assert.equal(issue.exempted, false);
  assert.deepEqual(Object.keys(issue.requirements).sort(), ['@deepseek-ai/dsh-client-runtime', '@deepseek-ai/dsh-tools']);
});

test('peer lower bound <0.4.0 still accepts 0.4.0-rc.1 (prerelease included, like cad-studio)', () => {
  const manifest = { name: 'cad', version: '0.52.1', peerDependencies: { '@deepseek-ai/dsh-tools': '>=0.2.2-rc.1 <0.4.0' } };
  assert.equal(evaluateCompatibilityFallback(manifest, RUNTIME), undefined);
});

test('empty, invalid and workspace: engines ranges reject every version', () => {
  for (const bad of ['', '   ', 'workspace:*', 42, null, 'not a range']) {
    const issue = evaluateCompatibilityFallback({ name: 'a', version: '1.0.0', engines: { dsh: bad } }, RUNTIME);
    assert.ok(issue, `expected rejection for ${JSON.stringify(bad)}`);
    assert.equal(Object.hasOwn(issue.requirements, 'engines.dsh'), true);
  }
});

test('exact-version exemptions mark the issue as exempted', () => {
  const manifest = { name: 'a', version: '1.0.0', engines: { dsh: '^0.3.0' } };
  const exemptions = { 'a@1.0.0': [RUNTIME] };
  const issue = evaluateCompatibilityFallback(manifest, RUNTIME, exemptions);
  assert.ok(issue);
  assert.equal(issue.exempted, true);
  const otherRuntime = evaluateCompatibilityFallback(manifest, RUNTIME, { 'a@1.0.0': ['0.4.0'] });
  assert.equal(otherRuntime.exempted, false);
});

test('malformed manifest throws TypeError', () => {
  assert.throws(() => evaluateCompatibilityFallback(null, RUNTIME), TypeError);
  assert.throws(() => evaluateCompatibilityFallback([], RUNTIME), TypeError);
});
