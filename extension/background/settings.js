import { platforms } from '../shared/platforms.js';

export function normalizeSettings(value) {
  const enabled = {};
  const valid = value && typeof value === 'object' && value.version === 1 && value.enabled && typeof value.enabled === 'object' && !Array.isArray(value.enabled);
  for (const { id } of platforms) enabled[id] = valid && typeof value.enabled[id] === 'boolean' ? value.enabled[id] : true;
  return { version: 1, enabled };
}

export async function readSettings() {
  const { settings } = await chrome.storage.local.get('settings');
  return normalizeSettings(settings);
}

export async function writeSettings(settings) {
  await chrome.storage.local.set({ settings: normalizeSettings(settings) });
}

let queue = Promise.resolve();
export function reconcileSettings() {
  const previous = queue;
  const run = (async () => {
    try { await previous; } catch { /* A later reconciliation can retry. */ }
    while (true) {
      const desired = await readSettings();
      const registered = await chrome.scripting.getRegisteredContentScripts();
      const ids = new Set(registered.map((script) => script.id));
      const remove = platforms.filter(({ id }) => ids.has(id) && !desired.enabled[id]).map(({ id }) => id);
      if (remove.length) await chrome.scripting.unregisterContentScripts({ ids: remove });
      const definitions = platforms.filter(({ id }) => desired.enabled[id]).map(({ id, matches, js, css }) => ({ id, matches, js, css, runAt: 'document_start', persistAcrossSessions: true }));
      const updates = definitions.filter(({ id }) => ids.has(id));
      if (updates.length) await chrome.scripting.updateContentScripts(updates);
      const scripts = definitions.filter(({ id }) => !ids.has(id));
      if (scripts.length) await chrome.scripting.registerContentScripts(scripts);
      await chrome.declarativeNetRequest.updateEnabledRulesets({
        enableRulesetIds: platforms.filter(({ id }) => desired.enabled[id]).map(({ rulesetId }) => rulesetId),
        disableRulesetIds: platforms.filter(({ id }) => !desired.enabled[id]).map(({ rulesetId }) => rulesetId)
      });
      const latest = await readSettings();
      if (JSON.stringify(desired) !== JSON.stringify(latest)) continue;
      await chrome.storage.local.set({ applied: desired });
      if (JSON.stringify(desired) === JSON.stringify(await readSettings())) break;
    }
  })();
  queue = run;
  return run;
}
