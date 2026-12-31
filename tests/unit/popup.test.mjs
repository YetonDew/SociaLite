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
  globalThis.chrome = {
    storage: {
      local: {
        async get() { return structuredClone(storage); },
        async set(value) { writes.push(structuredClone(value)); Object.assign(storage, structuredClone(value)); }
      },
      onChanged: { addListener(fn) { listener = fn; } }
    },
    tabs: { async query() { return [{ id: 7, url: 'https://facebook.com/messages' }]; }, async reload(id) { reloads.push(id); } }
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
    await elements.reload.handlers.click();
    assert.deepEqual(reloads, [7]);
  } finally {
    delete globalThis.document;
    delete globalThis.chrome;
  }
});
