import { normalizeSettings } from '../background/settings.js';

const ids = ['facebook', 'instagram', 'youtube'];
const names = { facebook: 'Facebook', instagram: 'Instagram', youtube: 'YouTube' };
let settings = normalizeSettings();
let applied;
let activeTabId;
const pending = new Map();
let queue = Promise.resolve();
let applyTimer;
let errorKind;

function showError(message, kind) {
  errorKind = kind;
  document.getElementById('error').textContent = message;
}
const applyTimeout = 5000;

function render() {
  for (const id of ids) {
    const input = document.getElementById(id);
    input.checked = pending.has(id) ? pending.get(id).value : settings.enabled[id];
    const matches = applied?.version === 1 && typeof applied.enabled?.[id] === 'boolean' && applied.enabled[id] === settings.enabled[id];
    const status = document.getElementById(`${id}-status`);
    const text = `${names[id]}: ${pending.has(id) || !matches ? 'Applying' : 'Applied'}`;
    if (status.textContent !== text) status.textContent = text;
  }
  const ready = ids.every((id) => applied?.version === 1 && typeof applied.enabled?.[id] === 'boolean' && applied.enabled[id] === settings.enabled[id]);
  document.getElementById('reload').disabled = pending.size > 0 || !ready || !activeTabId;
  if (ready) {
    clearTimeout(applyTimer);
    applyTimer = undefined;
    if (errorKind === 'timeout') showError('', undefined);
  } else if (!applyTimer) {
    applyTimer = setTimeout(() => {
      applyTimer = undefined;
      const currentReady = ids.every((id) => applied?.version === 1 && typeof applied.enabled?.[id] === 'boolean' && applied.enabled[id] === settings.enabled[id]);
      if (!currentReady && !errorKind) showError('Still not applied. Toggle the switch again to retry.', 'timeout');
    }, applyTimeout);
  }
}

async function refresh() {
  const values = await chrome.storage.local.get(['settings', 'applied']);
  if (errorKind === 'refresh') showError('', undefined);
  settings = normalizeSettings(values.settings);
  applied = values.applied;
  render();
}

for (const id of ids) {
  document.getElementById(id).addEventListener('change', (event) => {
    clearTimeout(applyTimer);
    applyTimer = undefined;
    if (errorKind === 'timeout') showError('', undefined);
    const entry = { value: event.target.checked };
    pending.set(id, entry);
    render();
    const previous = queue;
    queue = (async () => {
      await previous.catch(() => {});
      try {
        const values = await chrome.storage.local.get('settings');
        const next = normalizeSettings(values.settings);
        next.enabled[id] = entry.value;
        await chrome.storage.local.set({ settings: next });
        showError('', undefined);
      } catch {
        showError('Could not save settings. Please try again.', 'save');
      } finally {
        if (pending.get(id) === entry) pending.delete(id);
        try { await refresh(); }
        catch { if (errorKind !== 'save') showError('Could not refresh settings. Please try again.', 'refresh'); }
      }
    })();
  });
}
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'local' && (changes.settings || changes.applied)) {
    refresh().catch(() => {
      if (errorKind !== 'save') showError('Could not refresh settings. Please try again.', 'refresh');
    });
  }
});
document.getElementById('reload').addEventListener('click', async () => {
  if (!activeTabId) return;
  if (errorKind === 'reload') showError('', undefined);
  try { await chrome.tabs.reload(activeTabId); }
  catch { if (errorKind !== 'save') showError('Could not reload this tab.', 'reload'); }
});

try {
  const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
  const tab = tabs[0];
  const url = new URL(tab?.url);
  if (['http:', 'https:'].includes(url.protocol) && ids.some((id) => url.hostname === `${id}.com` || url.hostname.endsWith(`.${id}.com`))) activeTabId = tab.id;
} catch { /* No supported active tab. */ }
try { await refresh(); }
catch { if (errorKind !== 'save') showError('Could not refresh settings. Please try again.', 'refresh'); }
