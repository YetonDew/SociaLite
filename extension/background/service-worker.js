import { reconcileSettings } from './settings.js';

async function applySettings() {
  try { await reconcileSettings(); } catch { console.error('SocialLite settings reconciliation failed'); }
}

chrome.runtime.onInstalled.addListener(() => { void applySettings(); });
chrome.runtime.onStartup.addListener(() => { void applySettings(); });
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'local' && changes.settings) void applySettings();
});
