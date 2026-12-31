import { normalizeSettings } from '../background/settings.js';

const ids = ['facebook', 'instagram', 'youtube'];
const names = { facebook: 'Facebook', instagram: 'Instagram', youtube: 'YouTube' };
let settings = normalizeSettings();
let applied;
let activeTab;
const pending = new Map();
let queue = Promise.resolve();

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
  document.getElementById('reload').disabled = pending.size > 0 || !ready || !activeTab;
}

async function refresh() {
  const values = await chrome.storage.local.get(['settings', 'applied']);
  settings = normalizeSettings(values.settings);
  applied = values.applied;
  render();
}

for (const id of ids) {
  document.getElementById(id).addEventListener('change', (event) => {
    document.getElementById('error').textContent = '';
    const entry = { value: event.target.checked };
    pending.set(id, entry);
    render();
    queue = (async () => {
      await queue;
      try {
        const values = await chrome.storage.local.get('settings');
        const next = normalizeSettings(values.settings);
        next.enabled[id] = entry.value;
        await chrome.storage.local.set({ settings: next });
      } catch {
        document.getElementById('error').textContent = 'Could not save settings. Please try again.';
      } finally {
        if (pending.get(id) === entry) pending.delete(id);
        await refresh();
      }
    })();
  });
}
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'local' && (changes.settings || changes.applied)) refresh();
});
document.getElementById('reload').addEventListener('click', async () => {
  document.getElementById('error').textContent = '';
  if (!activeTab) return;
  try { await chrome.tabs.reload(activeTab.id); }
  catch { document.getElementById('error').textContent = 'Could not reload this tab.'; }
});

try {
  const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
  const tab = tabs[0];
  const url = new URL(tab?.url);
  if (['http:', 'https:'].includes(url.protocol) && ids.some((id) => url.hostname === `${id}.com` || url.hostname.endsWith(`.${id}.com`))) activeTab = tab;
} catch { /* No supported active tab. */ }
await refresh();
