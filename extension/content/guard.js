(() => {
  const [policy] = Object.values(globalThis.SocialLite?.policies ?? {});
  if (!policy) return;

  const grantKey = 'sociallite-shared-grant';
  const entryKey = 'sociallite-entry-redirect';
  const clickWindow = 2_000;
  const grantWindow = 15_000;
  const scrollKeys = new Set(['arrowup', 'arrowdown', 'pageup', 'pagedown', 'j', 'k']);

  function isRecent(time, now, duration) {
    return Number.isFinite(time) && time <= now && now - time <= duration;
  }

  function sameAddress(first, second) {
    return first?.split('#', 1)[0] === second.split('#', 1)[0];
  }

  function matchesGrant(grant, url, now, committed) {
    if (!grant) return false;
    if (grant.time === null) return sameAddress(grant.url, url.href);
    // At commit, the server may have redirected the granted address.
    return isRecent(grant.time, now, grantWindow) && (committed || sameAddress(grant.url, url.href));
  }

  function linkAction(result, { shared, sameItem, fromAuth, trustedChat, sameOrigin, otherContext }) {
    if (!result || result.allowed) return 'allow';
    if (shared) return sameItem ? 'allow' : 'fallback';
    if (fromAuth) {
      if (result.route === 'entry') return 'allow';
      return otherContext ? 'cancel' : 'fallback';
    }
    if (result.shareable && trustedChat) return otherContext || !sameOrigin ? 'openHere' : 'grant';
    return 'cancel';
  }

  function navigationAction(result, { shared, sameItem, fromAuth, entryVerified, granted, clickedInChat }) {
    if (!result || result.allowed || (result.route === 'entry' && entryVerified)) return 'allow';
    if (shared) return sameItem ? 'allow' : 'fallback';
    if (fromAuth) return result.route === 'entry' ? 'allow' : 'fallback';
    if (result.shareable && granted) return 'allow';
    if (result.shareable && clickedInChat) return 'grant';
    return 'cancel';
  }

  const { document, location, navigation } = window;
  // The registry loads one policy per document on its registered domain and subdomains.
  const domain = location.hostname.split('.').slice(-2).join('.');
  let currentUrl;
  let currentRoute;
  let entryPasswordField;
  let returnedToEntry = false;
  let domReady = document.readyState === 'complete';
  let shared = false;
  let lockScroll = false;
  let lastChatClick;
  let originalDisplay;
  let backLink;

  function classify(url) {
    if (!url || !['https:', 'http:'].includes(url.protocol)) return null;
    if (url.hostname !== domain && !url.hostname.endsWith('.' + domain)) return null;
    return policy.classify(url);
  }

  function readRecord(key) {
    try {
      const record = JSON.parse(window.sessionStorage.getItem(key));
      if (typeof record?.url === 'string') return record;
    } catch {
      // Storage can be disabled or contain a malformed record.
    }
    return null;
  }

  function writeRecord(key, record) {
    try {
      if (record) window.sessionStorage.setItem(key, JSON.stringify(record));
      else window.sessionStorage.removeItem(key);
      return true;
    } catch {
      return false;
    }
  }

  const readGrant = () => readRecord(grantKey);
  const writeGrant = grant => writeRecord(grantKey, grant);

  function showCover(cover) {
    const root = document.documentElement;
    root.toggleAttribute('data-sociallite-cover', cover);
    if (cover && !originalDisplay) {
      originalDisplay = [root.style.getPropertyValue('display'), root.style.getPropertyPriority('display')];
      root.style.setProperty('display', 'none', 'important');
    } else if (!cover && originalDisplay) {
      root.style.setProperty('display', ...originalDisplay);
      originalDisplay = undefined;
    }
  }

  function fallbackUrl() {
    const base = currentRoute === 'auth' ? `https://www.${domain}` : location.href;
    return new URL(policy.fallback, base);
  }

  function replaceWithFallback() {
    const fallback = fallbackUrl();
    if (fallback.href !== location.href) location.replace(fallback.href);
  }

  function showBackLink() {
    if (!shared || !document.body || backLink?.isConnected) return;
    backLink = document.createElement('a');
    backLink.href = fallbackUrl().href;
    backLink.textContent = 'Back to messages';
    Object.assign(backLink.style, {
      position: 'fixed', top: '12px', left: '12px', zIndex: '2147483647',
      padding: '7px 10px', background: '#fff', color: '#222', border: '1px solid #777',
      borderRadius: '4px', font: '14px system-ui, sans-serif', textDecoration: 'underline'
    });
    document.body.append(backLink);
  }

  function hasPasswordField() {
    // The form may change the password field's type while it is still in use.
    if (!entryPasswordField?.isConnected) {
      entryPasswordField = document.querySelector('input[type="password"]');
    }
    return Boolean(entryPasswordField);
  }

  function updateEntry() {
    const passwordPresent = hasPasswordField();
    showCover(!passwordPresent);
    if (passwordPresent) returnedToEntry = false;
    // While signed out, the site can send the messages address back here before its form
    // exists. Stay covered and wait for the form instead of redirecting forever.
    if (!passwordPresent && domReady && !returnedToEntry) {
      entryObserver.disconnect();
      writeRecord(entryKey, { url: location.href, time: Date.now() });
      replaceWithFallback();
    }
  }

  const entryObserver = new MutationObserver(updateEntry);

  function onCommit({ persisted = false } = {}) {
    const url = new URL(location.href);
    const result = policy.classify(url);
    const changedAddress = !sameAddress(currentUrl?.href, url.href);
    // A non-cancelable navigation may still commit after leaving a shared view.
    const leftShared = shared && changedAddress;
    currentUrl = url;
    currentRoute = result.route;
    if (changedAddress || persisted) lastChatClick = undefined;

    entryObserver.disconnect();
    const grant = readGrant();
    shared = Boolean(result.shareable && !leftShared && matchesGrant(grant, url, Date.now(), true));
    if (shared && grant.time !== null) {
      // A null time binds the one-use grant to this address for reloads.
      shared = writeGrant({ url: url.href, time: null });
    } else if (!shared && (changedAddress || persisted) && grant) {
      writeGrant(null);
    }
    lockScroll = shared && result.lockScroll;

    const root = document.documentElement;
    root.setAttribute('data-sociallite-route', result.route);
    if (shared) {
      root.setAttribute('data-sociallite-view', 'shared');
      showBackLink();
    } else {
      root.removeAttribute('data-sociallite-view');
      backLink?.remove();
    }
    const isEntry = result.route === 'entry';
    returnedToEntry = isEntry && isRecent(readRecord(entryKey)?.time, Date.now(), grantWindow);
    writeRecord(entryKey, null);
    if (isEntry) {
      entryObserver.observe(root, { subtree: true, childList: true, attributeFilter: ['type'] });
      updateEntry();
      return;
    }
    entryPasswordField = undefined;
    const blocked = !result.allowed && !shared;
    showCover(blocked);
    if (blocked) replaceWithFallback();
  }

  function cancelLink(event) {
    event.preventDefault();
    event.stopImmediatePropagation();
  }

  function onClick(event) {
    if (event.button !== (event.type === 'auxclick' ? 1 : 0)) return;
    const link = event.composedPath().find(node => node.matches?.('a[href], area[href]'));
    const url = link && URL.parse(link.getAttribute('href'), document.baseURI);
    const result = classify(url);
    const trustedChat = event.isTrusted && currentRoute === 'direct';
    if (result?.route === 'entry' && currentRoute === 'entry' && hasPasswordField()) return;

    const target = result && (link.getAttribute('target') ?? document.querySelector('base[target]')?.target);
    const otherContext = event.button === 1 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey ||
      Boolean(target && !['_self', '_top', '_parent'].includes(target.toLowerCase()));
    const sameOrigin = url?.origin === currentUrl.origin;
    const action = linkAction(result, {
      shared, sameItem: sameAddress(url?.href, currentUrl.href), fromAuth: currentRoute === 'auth',
      trustedChat, sameOrigin, otherContext
    });
    if (action === 'allow') {
      if (trustedChat) lastChatClick = Date.now();
      return;
    }
    if (action === 'cancel' || action === 'fallback') {
      cancelLink(event);
      if (action === 'fallback') replaceWithFallback();
      return;
    }
    // The grant is stored in this origin's sessionStorage.
    const destination = sameOrigin ? url : new URL(currentUrl.origin + url.pathname + url.search + url.hash);
    if (!sameOrigin && !classify(destination)?.shareable) {
      cancelLink(event);
      return;
    }
    lastChatClick = Date.now();
    const granted = writeGrant({ url: destination.href, time: lastChatClick });
    if (!granted || action === 'openHere') cancelLink(event);
    if (granted && action === 'openHere') location.assign(destination.href);
  }

  function onNavigate(event) {
    const url = new URL(event.destination.url);
    const result = classify(url);
    if (!result || result.allowed) return;
    const now = Date.now();
    const entryVerified = currentRoute === 'entry' && hasPasswordField();
    const action = navigationAction(result, {
      shared,
      sameItem: sameAddress(url.href, currentUrl.href),
      fromAuth: currentRoute === 'auth' || entryVerified,
      entryVerified,
      granted: result.shareable && matchesGrant(readGrant(), url, now, false),
      clickedInChat: currentRoute === 'direct' && url.origin === currentUrl.origin &&
        ['push', 'replace'].includes(event.navigationType) && isRecent(lastChatClick, now, clickWindow)
    });
    if (action === 'allow') return;
    if (action === 'grant' && writeGrant({ url: url.href, time: now })) return;

    if (event.cancelable) {
      event.preventDefault();
      if (action === 'fallback') replaceWithFallback();
    } else {
      if (fallbackUrl().href !== location.href) showCover(true);
      replaceWithFallback();
    }
  }

  function onScroll(event) {
    if (!lockScroll) return;
    if (event.type === 'keydown') {
      if (event.ctrlKey || event.metaKey || event.altKey || !scrollKeys.has(event.key.toLowerCase())) return;
      const target = event.composedPath()[0];
      if (target?.isContentEditable || target?.matches?.('input, textarea')) return;
    }
    event.preventDefault();
    event.stopImmediatePropagation();
  }

  function start() {
    onCommit();
    for (const type of ['click', 'auxclick']) window.addEventListener(type, onClick, true);
    for (const type of ['wheel', 'touchmove', 'keydown']) {
      window.addEventListener(type, onScroll, { capture: true, passive: false });
    }
    navigation?.addEventListener('navigate', onNavigate);
    navigation?.addEventListener('currententrychange', onCommit);
    window.addEventListener('pageshow', event => { if (event.persisted) onCommit(event); });
    document.addEventListener('DOMContentLoaded', () => {
      domReady = true;
      if (currentRoute === 'entry') updateEntry();
      showBackLink();
    }, { once: true });
  }

  if (document.documentElement) {
    start();
  } else {
    const rootObserver = new MutationObserver(() => {
      if (!document.documentElement) return;
      rootObserver.disconnect();
      start();
    });
    rootObserver.observe(document, { childList: true });
  }
})();
