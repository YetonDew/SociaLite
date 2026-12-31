import { test } from 'node:test';
import assert from 'node:assert/strict';

const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

test('popup saves settings, tracks applied state and reloads only on click', async () => {
  const ids = ['facebook', 'instagram', 'youtube'];
  const elements = Object.fromEntries([...ids, ...ids.map((id) => `${id}-status`), 'reload', 'error'].map((id) => [id, {
    checked: false, disabled: false, textContent: '', handlers: {},
    addEventListener(type, handler) { this.handlers[type] = handler; }
  }]));
  globalThis.document = { getElementById: (id) => elements[id] };
  const initial = { version: 1, enabled: { facebook: true, instagram: true, youtube: true } };
  const storage = { settings: structuredClone(initial), applied: structuredClone(initial) };
  const writes = [];
  const reloads = [];
  let listener;
  let failReload = false;
  globalThis.chrome = {
    storage: {
      local: {
        async get() { return structuredClone(storage); },
        async set(value) { writes.push(structuredClone(value)); Object.assign(storage, structuredClone(value)); }
      },
      onChanged: { addListener(fn) { listener = fn; } }
    },
    tabs: { async query() { return [{ id: 7, url: 'https://facebook.com/messages' }]; }, async reload(id) { if (failReload) throw new Error("reload failed"); reloads.push(id); } }
  };
  try {
    await import('../../extension/popup/popup.js');
    assert.deepEqual(reloads, []);
    assert.equal(elements['facebook-status'].textContent, 'Facebook: Applied');
    elements.facebook.checked = false;
    elements.facebook.handlers.change({ target: elements.facebook });
    assert.equal(elements.facebook.disabled, false);
    assert.equal(elements['facebook-status'].textContent, 'Facebook: Applying');
    assert.equal(elements['instagram-status'].textContent, 'Instagram: Applied');
    await tick();
    assert.deepEqual(writes.map(Object.keys), [['settings']]);
    assert.equal(elements['facebook-status'].textContent, 'Facebook: Applying');
    assert.equal(elements.reload.disabled, true);
    listener({ settings: {} }, 'local');
    await tick();
    assert.equal(elements['facebook-status'].textContent, 'Facebook: Applying');
    storage.applied.enabled.facebook = false;
    listener({ applied: {} }, 'local');
    await tick();
    assert.equal(elements['facebook-status'].textContent, 'Facebook: Applied');
    assert.equal(elements.reload.disabled, false);
    assert.deepEqual(reloads, []);
    failReload = true;
    await elements.reload.handlers.click();
    assert.match(elements.error.textContent, /Could not reload/);
    failReload = false;
    await elements.reload.handlers.click();
    assert.equal(elements.error.textContent, "");
    assert.deepEqual(reloads, [7]);
  } finally {
    delete globalThis.document;
    delete globalThis.chrome;
  }
});

test('errors persist through refresh and retries get a fresh timeout', async () => {
  const ids = ['facebook', 'instagram', 'youtube'];
  const elements = Object.fromEntries([...ids, ...ids.map((id) => `${id}-status`), 'reload', 'error'].map((id) => [id, {
    checked: false, disabled: false, textContent: '', handlers: {},
    addEventListener(type, handler) { this.handlers[type] = handler; }
  }]));
  const initial = { version: 1, enabled: { facebook: true, instagram: true, youtube: true } };
  const storage = { settings: structuredClone(initial), applied: structuredClone(initial) };
  let failSave = false;
  let failRefresh = false;
  let listener;
  let nextTimer = 0;
  const timers = new Map();
  const realSetTimeout = globalThis.setTimeout;
  const realClearTimeout = globalThis.clearTimeout;
  globalThis.setTimeout = (fn) => { const id = ++nextTimer; timers.set(id, fn); return id; };
  globalThis.clearTimeout = (id) => timers.delete(id);
  globalThis.document = { getElementById: (id) => elements[id] };
  globalThis.chrome = {
    storage: {
      local: {
        async get(key) {
          if (failRefresh && Array.isArray(key)) throw new Error('refresh failed');
          return structuredClone(storage);
        },
        async set(value) {
          if (failSave) throw new Error('save failed');
          Object.assign(storage, structuredClone(value));
        }
      },
      onChanged: { addListener(fn) { listener = fn; } }
    },
    tabs: { async query() { return []; } }
  };
  const flush = () => new Promise((resolve) => realSetTimeout(resolve, 0));
  try {
    await import('../../extension/popup/popup.js?errors');
    failSave = true;
    failRefresh = true;
    elements.facebook.checked = false;
    elements.facebook.handlers.change({ target: elements.facebook });
    await flush();
    assert.match(elements.error.textContent, /Could not save/);
    failRefresh = false;
    listener({ applied: {} }, 'local');
    await flush();
    assert.match(elements.error.textContent, /Could not save/);
    failSave = false;
    elements.facebook.checked = false;
    elements.facebook.handlers.change({ target: elements.facebook });
    await flush();
    assert.equal(elements.error.textContent, '');
    const firstTimer = [...timers.keys()][0];
    elements.facebook.handlers.change({ target: elements.facebook });
    assert.equal(timers.has(firstTimer), false);
    await flush();
    assert.equal(timers.size, 1);
    [...timers.values()][0]();
    assert.match(elements.error.textContent, /Still not applied/);
    storage.applied.enabled.facebook = false;
    listener({ applied: {} }, 'local');
    await flush();
    assert.equal(elements.error.textContent, '');
    failRefresh = true;
    listener({ applied: {} }, 'local');
    await flush();
    assert.match(elements.error.textContent, /Could not refresh/);
    failRefresh = false;
    storage.applied.enabled.facebook = true;
    listener({ applied: {} }, 'local');
    await flush();
    assert.equal(elements.error.textContent, '');
    [...timers.values()][0]();
    assert.match(elements.error.textContent, /Still not applied/);
  } finally {
    globalThis.setTimeout = realSetTimeout;
    globalThis.clearTimeout = realClearTimeout;
    delete globalThis.document;
    delete globalThis.chrome;
  }
});
