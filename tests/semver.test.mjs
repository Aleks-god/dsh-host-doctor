import test from 'node:test';
import assert from 'node:assert/strict';
import { compareVersions, parseVersion, satisfies } from '../src/core/semver.js';

test('parseVersion accepts semver with prerelease and build metadata', () => {
  assert.deepEqual(parseVersion('0.4.0-rc.1'), { major: 0, minor: 4, patch: 0, prerelease: ['rc', 1] });
  assert.deepEqual(parseVersion('v1.2.3+build.5'), { major: 1, minor: 2, patch: 3, prerelease: [] });
  assert.equal(parseVersion('not-a-version'), null);
  assert.equal(parseVersion('1.2'), null);
});

test('compareVersions orders prerelease identifiers numerically and lexically', () => {
  assert.equal(compareVersions('1.0.0-alpha', '1.0.0-alpha.1'), -1);
  assert.equal(compareVersions('1.0.0-alpha.1', '1.0.0-alpha.beta'), -1);
  assert.equal(compareVersions('1.0.0-beta.2', '1.0.0-beta.11'), -1);
  assert.equal(compareVersions('1.0.0-rc.1', '1.0.0'), -1);
  assert.equal(compareVersions('0.4.0-rc.1', '0.4.0'), -1);
  assert.equal(compareVersions('0.4.0-rc.1', '0.4.0-rc.1'), 0);
});

test('caret ranges follow DSH include-prerelease semantics', () => {
  const range = '^0.2.2-alpha.2';
  assert.equal(satisfies('0.2.2-rc.1', range), true);
  assert.equal(satisfies('0.2.2', range), true);
  assert.equal(satisfies('0.2.9', range), true);
  assert.equal(satisfies('0.3.0', range), false);
  assert.equal(satisfies('0.3.0-rc.1', range), false);
  assert.equal(satisfies('0.2.2-alpha.1', range), false);
  assert.equal(satisfies('0.4.0-rc.1', '^0.4.0-rc.1'), true);
  assert.equal(satisfies('0.4.1', '^0.4.0-rc.1'), true);
  assert.equal(satisfies('0.5.0-rc.1', '^0.4.0-rc.1'), false);
  assert.equal(satisfies('1.9.0', '^1.2.3'), true);
  assert.equal(satisfies('2.0.0-rc.1', '^1.2.3'), false);
});

test('comparator ranges include prereleases (DSH evaluator behaviour)', () => {
  assert.equal(satisfies('0.4.0-rc.1', '>=0.2.2-rc.1 <0.4.0'), true);
  assert.equal(satisfies('0.4.0', '>=0.2.2-rc.1 <0.4.0'), false);
  assert.equal(satisfies('0.2.1', '>=0.2.2-rc.1 <0.4.0'), false);
  assert.equal(satisfies('0.4.0-rc.1', '^0.1.0-rc.6'), false);
  assert.equal(satisfies('0.1.0-rc.6', '^0.1.0-rc.6'), true);
  assert.equal(satisfies('24.22.3', '^24.22.3 || >=26.13.1'), true);
  assert.equal(satisfies('26.14.0', '^24.22.3 || >=26.13.1'), true);
  assert.equal(satisfies('25.0.0', '^24.22.3 || >=26.13.1'), false);
});

test('tilde, x-ranges, hyphen ranges and unions', () => {
  assert.equal(satisfies('1.2.9', '~1.2.3'), true);
  assert.equal(satisfies('1.3.0', '~1.2.3'), false);
  assert.equal(satisfies('1.5.0', '1.x'), true);
  assert.equal(satisfies('2.0.0', '1.x'), false);
  assert.equal(satisfies('1.2.3', '1.2.3 - 2.0.0'), true);
  assert.equal(satisfies('2.0.0', '1.2.3 - 2.0.0'), true);
  assert.equal(satisfies('2.0.1', '1.2.3 - 2.0.0'), false);
  assert.equal(satisfies('3.0.0', '1.x || >=2.5.0'), true);
  assert.equal(satisfies('1.5.0', '1.2 - 1.6 || 2.x'), true);
  assert.equal(satisfies('1.0.0', '*'), true);
  assert.equal(satisfies('1.0.0', ''), true);
});

test('invalid input returns null instead of throwing', () => {
  assert.equal(satisfies('1.0.0', 'not-a-range'), null);
  assert.equal(satisfies('nope', '^1.0.0'), null);
  assert.equal(satisfies('1.0.0', '>=1.0.0 <'), null);
  assert.equal(satisfies('1.0.0', 123), null);
});
