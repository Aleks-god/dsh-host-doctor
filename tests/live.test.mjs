import test from 'node:test';
import assert from 'node:assert/strict';
import { liveChecks } from '../src/core/checks/live.js';

function stateWith(live) {
  return { live };
}

test('without a live adapter the section explains why it is unavailable', async () => {
  const rows = await liveChecks(stateWith(null));
  assert.equal(rows.length, 1);
  assert.equal(rows[0].id, 'live.status');
  assert.equal(rows[0].status, 'INFO');
});

test('all enabled rows active yields one PASS aggregate', async () => {
  const rows = await liveChecks(stateWith({
    async listPlugins() {
      return [
        { entryId: 'a', moduleName: 'plugin-a', enabled: true, fiberPhase: 'active' },
        { entryId: 'b', moduleName: 'plugin-b', enabled: false, fiberPhase: null },
      ];
    },
    async listBundles() { return [{ name: 'bundle-a', enabled: true, availability: 'profile', installed: true }]; },
    async listVersionExemptions() { return { exemptions: {}, warnings: [] }; },
  }));
  assert.equal(rows.filter((row) => row.status === 'FAIL').length, 0);
  assert.equal(rows.find((row) => row.id === 'live.plugins').status, 'PASS');
  assert.equal(rows.find((row) => row.id === 'live.bundles').status, 'PASS');
});

test('pending and failed rows are reported with diagnostics; failed is a FAIL', async () => {
  const rows = await liveChecks(stateWith({
    async listPlugins() {
      return [
        { entryId: 'ok', moduleName: 'ok-plugin', enabled: true, fiberPhase: 'active' },
        { entryId: 'pending-1', moduleName: 'godot-bridge', enabled: true, fiberPhase: 'pending', diagnostic: 'waiting for service: timer' },
        { entryId: 'failed-1', moduleName: 'bad-plugin', enabled: true, fiberPhase: 'failed', diagnostic: 'boom' },
        { entryId: 'off', moduleName: 'off-plugin', enabled: false, fiberPhase: null },
      ];
    },
    async listBundles() { return []; },
    async listVersionExemptions() { return { exemptions: {}, warnings: [] }; },
  }));
  const pending = rows.find((row) => row.id === 'live.plugin.pending-1');
  const failed = rows.find((row) => row.id === 'live.plugin.failed-1');
  assert.equal(pending.status, 'WARN');
  assert.match(pending.message, /waiting for service: timer/);
  assert.equal(failed.status, 'FAIL');
  assert.match(failed.message, /boom/);
  const aggregate = rows.find((row) => row.id === 'live.plugins');
  assert.equal(aggregate.status, 'INFO');
  assert.match(aggregate.message, /2 need attention/);
});

test('missing bundles, bundle errors and exemption warnings are reported', async () => {
  const rows = await liveChecks(stateWith({
    async listPlugins() { return []; },
    async listBundles() {
      return [
        { name: 'gone', enabled: true, availability: 'missing' },
        { name: 'broken', enabled: true, availability: 'profile', installed: true, error: { code: 'incompatible-version', diagnostic: 'requires DSH 0.1' } },
        { name: 'fine', enabled: true, availability: 'installation', installed: false },
        { name: '@deepseek-ai/dsh-desktop-host', enabled: true, availability: 'profile', installed: false },
        { name: 'off', enabled: false, availability: 'profile', installed: false },
      ];
    },
    async listVersionExemptions() { return { exemptions: {}, warnings: ['rejected record x'] }; },
  }));
  assert.equal(rows.find((row) => row.id === 'live.bundle.gone').status, 'FAIL');
  assert.equal(rows.find((row) => row.id === 'live.bundle.broken').status, 'FAIL');
  assert.match(rows.find((row) => row.id === 'live.bundle.broken').message, /incompatible-version/);
  assert.equal(rows.find((row) => row.id === 'live.exemptions').status, 'WARN');
  assert.equal(rows.some((row) => row.id === 'live.bundle.fine'), false);
  // Application-managed bundles (no source, e.g. dsh-desktop-host) are not profile installs and must not be flagged.
  assert.equal(rows.some((row) => row.id === 'live.bundle.@deepseek-ai/dsh-desktop-host'), false);
});

test('adapter failures degrade to WARN instead of crashing checks', async () => {
  const rows = await liveChecks(stateWith({
    async listPlugins() { throw new Error('list failed'); },
    async listBundles() { throw new Error('bundles failed'); },
    async listVersionExemptions() { throw new Error('ignored'); },
  }));
  assert.equal(rows.find((row) => row.id === 'live.plugins').status, 'WARN');
  assert.match(rows.find((row) => row.id === 'live.plugins').message, /list failed/);
  assert.equal(rows.find((row) => row.id === 'live.bundles').status, 'WARN');
  assert.equal(rows.some((row) => row.id === 'live.exemptions'), false);
});
