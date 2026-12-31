import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeSettings, reconcileSettings } from '../../extension/background/settings.js';

test('missing and invalid settings default to enabled', () => {
  for (const value of [undefined, null, {}, { version: 2, enabled: { facebook: false } }]) {
    assert.deepEqual(normalizeSettings(value).enabled, { facebook: true, instagram: true, youtube: true });
  }
  assert.equal(normalizeSettings({ version: 1, enabled: { facebook: 'no' } }).enabled.facebook, true);
});

test('overlapping reconciliations apply the latest settings', async (t) => {
  const originalChrome = globalThis.chrome;
  t.after(() => { if (originalChrome === undefined) delete globalThis.chrome; else globalThis.chrome = originalChrome; });
  const state = { settings: { version: 1, enabled: { facebook: true, instagram: true, youtube: true } } };
  const ids = ['facebook', 'instagram', 'youtube'];
  let scripts = ids.map((id) => ({ id }));
  const rules = new Set(ids);
  const removed = [];
  let release, signalStarted;
  const gate = new Promise((resolve) => { release = resolve; });
  const started = new Promise((resolve) => { signalStarted = resolve; });
  let first = true;
  globalThis.chrome = {
    storage: { local: { async get(key) { return { [key]: state[key] }; }, async set(value) { Object.assign(state, value); } } },
    scripting: {
      async getRegisteredContentScripts() { if (first) { first = false; signalStarted(); await gate; } return scripts; },
      async unregisterContentScripts({ ids }) { removed.push(...ids); scripts = scripts.filter((s) => !ids.includes(s.id)); },
      async registerContentScripts(value) { scripts.push(...value); },
      async updateContentScripts(value) { scripts = scripts.map((s) => value.find((v) => v.id === s.id) || s); }
    },
    declarativeNetRequest: { async updateEnabledRulesets({ enableRulesetIds, disableRulesetIds }) { for (const id of disableRulesetIds) rules.delete(id); for (const id of enableRulesetIds) rules.add(id); } }
  };
  const a = reconcileSettings();
  await started;
  state.settings = { version: 1, enabled: { facebook: false, instagram: true, youtube: false } };
  const b = reconcileSettings();
  release();
  await Promise.all([a, b]);
  assert.deepEqual(scripts, [{ id: 'instagram', matches: ['*://*.instagram.com/*'], js: ['platforms/instagram/policy.js', 'content/guard.js'], css: ['platforms/instagram/filter.css'], runAt: 'document_start', persistAcrossSessions: true }]);
  assert.deepEqual(removed.sort(), ['facebook', 'youtube']);
  assert.deepEqual([...rules], ['instagram']);
  assert.deepEqual(state.applied, state.settings);
});
