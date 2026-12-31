import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';

const source = await readFile(new URL('../../extension/content/guard.js', import.meta.url), 'utf8');
const origin = 'https://www.example.test';
const absolute = path => new URL(path, origin).href;
const policy = {
  fallback: '/chat',
  signIn: '/login',
  itemParams: ['media'],
  classify(url) {
    if (url.hostname === 'accounts.example.test') return { allowed: true, route: 'auth' };
    if (url.pathname === '/') return { allowed: false, route: 'entry' };
    if (url.pathname === '/login') return { allowed: true, route: 'auth' };
    if (url.pathname.startsWith('/chat')) return { allowed: true, route: 'direct' };
    if (url.pathname.startsWith('/item/')) {
      return { allowed: false, route: 'shared', shareable: true, lockScroll: url.pathname !== '/item/post' };
    }
    return { allowed: false, route: 'blocked' };
  }
};

function eventTarget() {
  const listeners = new Map();
  return {
    addEventListener(type, handler, options) { listeners.set(type, { handler, options }); },
    emit(type, properties = {}) {
      const event = {
        type,
        prevented: false,
        stopped: false,
        composedPath() { return []; },
        preventDefault() { this.prevented = true; },
        stopImmediatePropagation() { this.stopped = true; },
        ...properties
      };
      listeners.get(type)?.handler(event);
      return event;
    },
    options(type) { return listeners.get(type)?.options; }
  };
}

function start(path, options = {}) {
  const store = options.store ?? new Map();
  const attributes = new Map();
  const replacements = [];
  const assignments = [];
  const observers = [];
  const timers = new Map();
  let now = options.now ?? 100_000;
  let back;
  let display = options.display ?? '';
  let priority = options.priority ?? '';
  const root = {
    setAttribute(name, value) { attributes.set(name, value); },
    removeAttribute(name) { attributes.delete(name); },
    toggleAttribute(name, present) {
      if (present) attributes.set(name, '');
      else attributes.delete(name);
    },
    style: {
      getPropertyValue() { return display; },
      getPropertyPriority() { return priority; },
      setProperty(name, value, importance) {
        assert.equal(name, 'display');
        display = value;
        priority = importance;
      }
    }
  };
  const location = {
    href: absolute(path),
    hostname: new URL(absolute(path)).hostname,
    replace(url) { replacements.push(url); },
    assign(url) { assignments.push(url); }
  };
  const document = {
    ...eventTarget(),
    readyState: options.loading ? 'loading' : 'complete',
    documentElement: options.rootMissing ? null : root,
    get baseURI() { return location.href; },
    body: {
      append(link) {
        back = link;
        link.isConnected = true;
      }
    },
    createElement(tag) {
      assert.equal(tag, 'a');
      return { style: {}, remove() { this.isConnected = false; } };
    },
    querySelector(selector) {
      if (selector === 'base[target]') return options.baseTarget && { target: options.baseTarget };
      assert.equal(selector, 'input[type="password"]');
      return this.passwordField?.type === 'password' ? this.passwordField : null;
    }
  };
  const window = {
    ...eventTarget(),
    document,
    location,
    navigation: eventTarget(),
    sessionStorage: {
      getItem(key) { return store.get(key) ?? null; },
      setItem(key, value) { store.set(key, value); },
      removeItem(key) { store.delete(key); }
    }
  };
  if (options.storageDenied) {
    Object.defineProperty(window, 'sessionStorage', {
      get() { throw new Error('Storage disabled'); }
    });
  }
  runInNewContext(source, {
    Date: { now: () => now },
    setTimeout(callback) { timers.set(timers.size + 1, callback); return timers.size; },
    clearTimeout(id) { timers.delete(id); },
    MutationObserver: class {
      constructor(callback) { observers.push({ callback, observer: this }); }
      observe() { this.active = true; }
      disconnect() { this.active = false; }
    },
    SocialLite: { policies: { synthetic: options.policy ?? policy } },
    URL,
    window
  });

  function mutate() {
    for (const { callback, observer } of observers) {
      if (observer.active) callback();
    }
  }

  return {
    attributes, assignments, replacements, store, window,
    get back() { return back; },
    get display() { return display; },
    get priority() { return priority; },
    tick(milliseconds) { now += milliseconds; },
    insertRoot() { document.documentElement = root; mutate(); },
    mutate,
    runTimers() { for (const callback of timers.values()) callback(); timers.clear(); },
    passwordField(input) {
      if (document.passwordField) document.passwordField.isConnected = false;
      if (input) input.isConnected = true;
      document.passwordField = input;
      mutate();
    },
    finishParsing() { document.readyState = 'complete'; document.emit('DOMContentLoaded'); },
    click(href, { target = null, type = 'click', ...properties } = {}) {
      const link = { matches: () => true, getAttribute: name => ({ href, target })[name] };
      return window.emit(type, {
        button: type === 'auxclick' ? 1 : 0,
        isTrusted: true,
        composedPath: () => href === null ? [{}] : [{}, link],
        ...properties
      });
    },
    navigate(destination, properties = {}) {
      return window.navigation.emit('navigate', {
        destination: { url: absolute(destination) },
        navigationType: 'push',
        cancelable: true,
        ...properties
      });
    },
    commit(destination) {
      location.href = absolute(destination);
      window.navigation.emit('currententrychange');
    }
  };
}

test('marks routes, cancels blocked navigation, and covers a blocked commit', () => {
  const guard = start('/chat');
  assert.equal(guard.attributes.get('data-sociallite-route'), 'direct');
  assert.equal(guard.navigate('/blocked').prevented, true);
  assert.deepEqual(guard.replacements, []);
  guard.commit('/blocked');
  assert.equal(guard.attributes.get('data-sociallite-route'), 'blocked');
  assert.equal(guard.attributes.has('data-sociallite-cover'), true);
  assert.equal(guard.display, 'none');
  assert.deepEqual(guard.replacements, [absolute('/chat')]);
  guard.commit('/chat');
  assert.equal(guard.attributes.has('data-sociallite-cover'), false);
  assert.equal(guard.display, '');
});

test('uses the fallback for noncancelable navigation and never replaces the current URL', () => {
  const guard = start('/chat/one');
  assert.equal(guard.navigate('/blocked', { cancelable: false }).prevented, false);
  assert.deepEqual(guard.replacements, [absolute('/chat')]);
  const badFallback = start('/blocked', { policy: { ...policy, fallback: './blocked' } });
  assert.equal(badFallback.attributes.has('data-sociallite-cover'), true);
  assert.deepEqual(badFallback.replacements, []);
  const atFallback = start('/chat');
  atFallback.navigate('/blocked', { cancelable: false });
  assert.deepEqual(atFallback.replacements, []);
  assert.equal(atFallback.attributes.has('data-sociallite-cover'), false);
  atFallback.commit('/blocked');
  assert.deepEqual(atFallback.replacements, [absolute('/chat')]);
});

test('captures normal, modified and middle clicks to blocked links', () => {
  const guard = start('/chat');
  assert.equal(guard.window.options('click'), true);
  assert.equal(guard.window.options('auxclick'), true);
  for (const modifiers of [{}, { ctrlKey: true }, { metaKey: true }, { shiftKey: true },
    { type: 'auxclick' }, { target: '_blank' }]) {
    const event = guard.click('/blocked', modifiers);
    assert.equal(event.prevented, true);
    assert.equal(event.stopped, true);
  }
  assert.deepEqual(guard.replacements, []);
  assert.equal(guard.click('/blocked', { type: 'auxclick', button: 2 }).prevented, false);
  assert.equal(guard.click('https://m.example.test/blocked').prevented, true);
});

test('preserves personal media viewers, attachments and off-site links', () => {
  const guard = start('/chat');
  for (const href of ['/chat/media', 'blob:https://www.example.test/attachment',
    'https://cdn.example.net/image.jpg', 'https://example.test.other.net/blocked', null]) {
    for (const modifiers of [{}, { type: 'auxclick' }, { ctrlKey: true }]) {
      assert.equal(guard.click(href, modifiers).prevented, false);
    }
  }
  assert.equal(guard.navigate('/chat/media').prevented, false);
  assert.equal(guard.store.size, 0);
});

test('allows sign-in to reach the entry check and sends blocked continuations to the fallback', () => {
  const login = start('/login');
  assert.equal(login.click('/').prevented, false);
  assert.equal(login.navigate('/').prevented, false);
  login.commit('/');
  assert.equal(login.attributes.get('data-sociallite-route'), 'entry');
  assert.equal(login.attributes.has('data-sociallite-cover'), true);
  assert.deepEqual(login.replacements, [absolute('/chat')]);

  const auth = start('/login');
  const click = auth.click('/blocked');
  assert.equal(click.prevented, true);
  assert.equal(click.stopped, true);
  assert.deepEqual(auth.replacements, [absolute('/chat')]);
  assert.equal(auth.navigate('/blocked').prevented, true);
  assert.deepEqual(auth.replacements, [absolute('/chat'), absolute('/chat')]);
});

test('uses the main host for blocked continuations from an auth subdomain', () => {
  const auth = start('https://accounts.example.test/security');
  const blocked = absolute('/blocked');
  assert.equal(auth.attributes.get('data-sociallite-route'), 'auth');
  assert.equal(auth.click(blocked).prevented, true);
  assert.deepEqual(auth.replacements, [absolute('/chat')]);
  assert.equal(auth.navigate(blocked).prevented, true);
  assert.deepEqual(auth.replacements, [absolute('/chat'), absolute('/chat')]);
});

test('cancels blocked links that would open outside the current sign-in page', () => {
  const auth = start('/login');
  for (const options of [{ target: '_blank' }, { target: 'help' }, { ctrlKey: true },
    { metaKey: true }, { shiftKey: true }, { altKey: true }, { type: 'auxclick' }]) {
    const click = auth.click('/blocked', options);
    assert.equal(click.prevented, true);
    assert.equal(click.stopped, true);
    assert.deepEqual(auth.replacements, [], JSON.stringify(options));
  }
  const baseTarget = start('/login', { baseTarget: '_blank' });
  assert.equal(baseTarget.click('/blocked').prevented, true);
  assert.deepEqual(baseTarget.replacements, []);
});

test('covers the entry route until a password field exists and reads no value', () => {
  const guard = start('/', { loading: true, rootMissing: true, display: 'block', priority: 'important' });
  guard.insertRoot();
  assert.equal(guard.attributes.get('data-sociallite-route'), 'entry');
  assert.equal(guard.attributes.has('data-sociallite-cover'), true);
  assert.equal(guard.priority, 'important');
  assert.deepEqual(guard.replacements, []);
  const password = { type: 'password', get value() { assert.fail('Read the password field value'); } };
  guard.passwordField(password);
  guard.finishParsing();
  assert.equal(guard.display, 'block');
  assert.equal(guard.priority, 'important');
  assert.equal(guard.attributes.has('data-sociallite-cover'), false);
  assert.deepEqual(guard.replacements, []);
  assert.equal(guard.navigate('/#sign-in').prevented, false);
  password.type = 'text';
  guard.mutate();
  assert.equal(guard.attributes.has('data-sociallite-cover'), false);
  assert.equal(guard.click('#').prevented, false);
  assert.equal(guard.navigate('/#sign-in').prevented, false);
  guard.commit('/#sign-in');
  assert.equal(guard.attributes.has('data-sociallite-cover'), false);
  assert.deepEqual(guard.replacements, []);

  guard.passwordField(null);
  assert.equal(guard.attributes.has('data-sociallite-cover'), true);
  assert.deepEqual(guard.replacements, [absolute('/chat')]);

  const noField = start('/', { loading: true });
  noField.finishParsing();
  assert.equal(noField.attributes.has('data-sociallite-cover'), true);
  assert.deepEqual(noField.replacements, [absolute('/chat')]);
});

test('waits for a late sign-in form when the messages address returns to the entry route', () => {
  const store = new Map();
  assert.deepEqual(start('/', { store }).replacements, [absolute('/chat')]);
  const returned = start('/', { store });
  assert.deepEqual(returned.replacements, []);
  assert.equal(returned.attributes.has('data-sociallite-cover'), true);
  returned.commit('/');
  assert.deepEqual(returned.replacements, []);
  returned.passwordField({ type: 'password' });
  returned.runTimers();
  assert.deepEqual(returned.replacements, []);
  assert.equal(returned.attributes.has('data-sociallite-cover'), false);
  returned.passwordField(null);
  assert.equal(returned.attributes.has('data-sociallite-cover'), true);
  assert.deepEqual(returned.replacements, [absolute('/chat')]);

  const noForm = start('/', { store: new Map([...store]) });
  assert.deepEqual(noForm.replacements, []);
  noForm.runTimers();
  assert.deepEqual(noForm.replacements, [absolute('/login')]);

  // Reaching the messages ends the wait, so a later visit redirects at once.
  start('/chat', { store });
  assert.deepEqual(start('/', { store }).replacements, [absolute('/chat')]);
  assert.deepEqual(start('/', { store, now: 200_000 }).replacements, [absolute('/chat')]);
});

test('sends a blocked sign-in continuation from the verified entry route to the fallback', () => {
  const entry = start('/', { loading: true });
  assert.equal(entry.navigate('/blocked').prevented, true);
  assert.deepEqual(entry.replacements, []);

  entry.passwordField({ type: 'password' });
  entry.finishParsing();
  const click = entry.click('/blocked');
  assert.equal(click.prevented, true);
  assert.equal(click.stopped, true);
  assert.deepEqual(entry.replacements, []);
  assert.equal(entry.navigate('/blocked').prevented, true);
  assert.deepEqual(entry.replacements, [absolute('/chat')]);
});

test('requires a trusted click in chat to open a shared address', () => {
  const noGrant = start('/item/1');
  assert.deepEqual(noGrant.replacements, [absolute('/chat')]);
  assert.equal(noGrant.attributes.has('data-sociallite-cover'), true);

  const chat = start('/chat');
  assert.equal(chat.click('/item/1', { isTrusted: false }).prevented, true);
  chat.click(null, { isTrusted: false });
  assert.equal(chat.navigate('/item/1').prevented, true);
  assert.equal(chat.store.size, 0);
  const outsideChat = start('/login');
  assert.equal(outsideChat.click('/item/1').prevented, true);
  assert.equal(outsideChat.store.size, 0);

  assert.equal(chat.click('/item/1').prevented, false);
  assert.deepEqual([...chat.store.values()].map(JSON.parse), [{ url: absolute('/item/1'), time: 100_000 }]);
  assert.equal(chat.navigate('/item/1').prevented, false);
  chat.commit('/item/1');
  assert.equal(chat.attributes.get('data-sociallite-view'), 'shared');
  assert.equal(chat.back.textContent, 'Back to messages');
  assert.equal(chat.back.href, absolute('/chat'));
});

test('opens shared links targeting another context in the same tab', () => {
  for (const click of [{ target: '_blank' }, { target: 'named' }, { ctrlKey: true },
    { metaKey: true }, { shiftKey: true }, { type: 'auxclick' }]) {
    const guard = start('/chat');
    const event = guard.click('/item/1', click);
    assert.equal(event.prevented, true);
    assert.equal(event.stopped, true);
    assert.deepEqual(guard.assignments, [absolute('/item/1')]);
    assert.equal(guard.navigate('/item/1').prevented, false);
  }
  const guard = start('/chat', { baseTarget: '_blank' });
  assert.equal(guard.click('/item/1').prevented, true);
  assert.deepEqual(guard.assignments, [absolute('/item/1')]);
});

test('opens trusted same-site links on the chat origin with a grant', () => {
  for (const host of ['https://example.test', 'https://m.example.test', 'http://www.example.test']) {
    const guard = start('/chat');
    const path = '/item/1?media=42';
    const href = `${host.replace('://', '://user:secret@')}/item/1?token=secret&media=42#secret`;
    assert.equal(guard.click(href, { isTrusted: false }).prevented, true);
    assert.equal(guard.store.size, 0);
    assert.deepEqual(guard.assignments, []);

    const click = guard.click(href);
    assert.equal(click.prevented, true);
    assert.equal(click.stopped, true);
    assert.deepEqual(guard.assignments, [absolute(path)]);
    assert.deepEqual([...guard.store.values()].map(JSON.parse), [{ url: absolute(path), time: 100_000 }]);
    assert.equal(guard.navigate(path).prevented, false);
    guard.commit(path);
    assert.equal(guard.attributes.get('data-sociallite-view'), 'shared');
  }
});

test('cancels a same-site share when its chat-origin address is not shareable', () => {
  const guard = start('/chat', {
    policy: {
      ...policy,
      classify(url) {
        if (url.origin === origin && url.pathname === '/item/host-only') {
          return { allowed: false, route: 'blocked' };
        }
        return policy.classify(url);
      }
    }
  });
  const click = guard.click('https://m.example.test/item/host-only');
  assert.equal(click.prevented, true);
  assert.equal(click.stopped, true);
  assert.deepEqual(guard.assignments, []);
  assert.equal(guard.store.size, 0);
  assert.equal(guard.navigate('/item/other').prevented, true);
});

test('permits a site navigation only within two seconds of a trusted chat click', () => {
  const recent = start('/chat');
  recent.click(null);
  recent.tick(2_000);
  assert.equal(recent.navigate('/item/1').prevented, false);
  recent.commit('/item/1');
  assert.equal(recent.attributes.get('data-sociallite-view'), 'shared');

  const old = start('/chat');
  old.click(null);
  old.tick(2_001);
  assert.equal(old.navigate('/item/1').prevented, true);
  assert.equal(old.store.size, 0);
});

test('binds a grant to the first shareable commit, including a redirect, and keeps it for reloads', () => {
  const chat = start('/chat');
  chat.click('/item/redirect');
  const view = start('/item/1', { store: chat.store, now: 115_000 });
  assert.equal(view.attributes.get('data-sociallite-view'), 'shared');
  assert.deepEqual([...chat.store.values()].map(JSON.parse), [{ url: absolute('/item/1'), time: null }]);
  const reload = start('/item/1', { store: chat.store, now: 300_000 });
  assert.equal(reload.attributes.get('data-sociallite-view'), 'shared');
  reload.commit('/chat');
  assert.equal(reload.attributes.has('data-sociallite-view'), false);
  assert.equal(reload.back.isConnected, false);
  assert.equal(reload.navigate('/item/1', { navigationType: 'traverse' }).prevented, true);
  assert.equal(chat.store.size, 0);
});

test('expires the grant when the chat is restored from the back-forward cache', () => {
  const chat = start('/chat');
  chat.click('/item/1');
  const view = start('/item/1', { store: chat.store });
  view.window.emit('pageshow', { persisted: true });
  assert.equal(view.attributes.get('data-sociallite-view'), 'shared');
  assert.equal(chat.store.size, 1);

  chat.window.emit('pageshow', { persisted: true });
  assert.equal(chat.store.size, 0);
  assert.equal(chat.navigate('/item/1', { navigationType: 'traverse' }).prevented, true);
  assert.equal(chat.navigate('/item/1').prevented, true);
});

test('rejects expired grants and fails closed if session storage is disabled', () => {
  const chat = start('/chat');
  chat.click('/item/1');
  const expired = start('/item/1', { store: chat.store, now: 115_001 });
  assert.deepEqual(expired.replacements, [absolute('/chat')]);
  assert.equal(expired.store.size, 0);
  const noStorage = start('/chat', { storageDenied: true });
  assert.equal(noStorage.click('/item/1').prevented, true);
  assert.equal(noStorage.navigate('/item/1').prevented, true);
});

test('routes blocked links and history navigation from a shared view to the fallback', () => {
  const chat = start('/chat');
  chat.click('/item/1');
  chat.commit('/item/1');
  assert.equal(chat.navigate('/item/1', { navigationType: 'reload' }).prevented, false);
  assert.equal(chat.click('/item/2', { ctrlKey: true }).prevented, true);
  assert.deepEqual(chat.replacements, [absolute('/chat')]);
  assert.equal(chat.navigate('/item/2', { navigationType: 'traverse' }).prevented, true);
  assert.deepEqual(chat.replacements, [absolute('/chat'), absolute('/chat')]);
  assert.equal(chat.navigate('/chat', { navigationType: 'traverse' }).prevented, false);
  chat.commit('/item/2');
  assert.equal(chat.attributes.has('data-sociallite-view'), false);
  assert.equal(chat.attributes.has('data-sociallite-cover'), true);
  assert.equal(chat.replacements.at(-1), absolute('/chat'));
});

test('keeps a shared grant through fragment changes and distinguishes query values', () => {
  const guard = start('/chat');
  guard.click('/item/1?media=42#player');
  guard.tick(2_001);
  assert.equal(guard.navigate('/item/1?media=42#start', { navigationType: 'replace' }).prevented, false);
  guard.commit('/item/1?media=42#start');
  assert.equal(guard.attributes.get('data-sociallite-view'), 'shared');
  assert.equal(guard.click('#').prevented, false);
  assert.equal(guard.navigate('/item/1?media=42#controls').prevented, false);
  guard.commit('/item/1?media=42#controls');
  assert.equal(guard.attributes.get('data-sociallite-view'), 'shared');
  assert.equal(guard.attributes.has('data-sociallite-cover'), false);
  assert.deepEqual(guard.replacements, []);

  const reload = start('/item/1?media=42#reload', { store: guard.store });
  assert.equal(reload.attributes.get('data-sociallite-view'), 'shared');
  assert.equal(reload.click('?media=43').prevented, true);
  assert.equal(reload.navigate('/item/1?media=43').prevented, true);
  assert.deepEqual(reload.replacements, [absolute('/chat'), absolute('/chat')]);
});

test('stores and compares only the part of an address that identifies an item', () => {
  const saved = guard => JSON.stringify([...guard.store.values()]);
  const guard = start('/chat');
  guard.click(`${origin.replace('://', '://user:secret@')}/item/1?media=42&token=secret#secret`);
  assert.deepEqual([...guard.store.values()].map(JSON.parse), [{ url: absolute('/item/1?media=42'), time: 100_000 }]);
  assert.equal(guard.navigate('/item/1?media=42&token=secret').prevented, false);
  guard.commit('/item/1?media=42&token=secret#secret');
  assert.equal(guard.attributes.get('data-sociallite-view'), 'shared');
  assert.doesNotMatch(saved(guard), /secret/);
  guard.commit('/item/1?media=42&slide=2');
  assert.equal(guard.attributes.get('data-sociallite-view'), 'shared');

  const reload = start('/item/1?token=x&media=%34%32', { store: guard.store });
  assert.equal(reload.attributes.get('data-sociallite-view'), 'shared');

  const thread = start('/chat?thread=1');
  assert.equal(thread.click('mailto:someone@example.test').prevented, false);
  thread.commit('/chat?thread=2');
  assert.equal(thread.navigate('/item/1').prevented, true);

  const site = start('/chat');
  site.click(null);
  assert.equal(site.navigate('/item/1?token=secret').prevented, false);
  assert.equal(site.store.size, 1);
  assert.doesNotMatch(saved(site), /secret/);
  assert.doesNotMatch(saved(start('/?token=secret')), /secret/);
});

test('locks only the scrolling inputs for views that request it', () => {
  for (const locked of [true, false]) {
    const guard = start('/chat');
    const item = locked ? '/item/1' : '/item/post';
    guard.click(item);
    guard.commit(item);
    for (const type of ['wheel', 'touchmove']) {
      assert.equal(guard.window.options(type).passive, false);
      const event = guard.window.emit(type);
      assert.equal(event.prevented, locked);
      assert.equal(event.stopped, locked);
    }
    for (const key of ['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'j', 'K']) {
      assert.equal(guard.window.emit('keydown', { key }).prevented, locked);
    }
    for (const key of [' ', 'ArrowLeft', 'ArrowRight', 'm', 'MediaPlayPause', 'AudioVolumeUp']) {
      assert.equal(guard.window.emit('keydown', { key }).prevented, false);
    }
  }
});

test('preserves shared-view typing and modified keyboard shortcuts', () => {
  const guard = start('/chat');
  guard.click('/item/1');
  guard.commit('/item/1');

  for (const tag of ['input', 'textarea']) {
    const field = { matches: selector => selector.split(', ').includes(tag) };
    const event = guard.window.emit('keydown', { key: 'j', composedPath: () => [field] });
    assert.equal(event.prevented, false, tag);
    assert.equal(event.stopped, false, tag);
  }
  const editable = { isContentEditable: true };
  const edit = guard.window.emit('keydown', { key: 'ArrowDown', composedPath: () => [editable] });
  assert.equal(edit.prevented, false);
  guard.window.emit('keydown', {
    key: { toLowerCase() { assert.fail('Read a key typed into a field'); } },
    composedPath: () => [editable]
  });
  assert.equal(edit.stopped, false);

  for (const modifier of ['ctrlKey', 'metaKey', 'altKey']) {
    const event = guard.window.emit('keydown', { key: 'k', [modifier]: true });
    assert.equal(event.prevented, false, modifier);
    assert.equal(event.stopped, false, modifier);
  }
});
