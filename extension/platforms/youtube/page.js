/* Portions adapted from ShortStop, Copyright (c) 2026 Yameen Munir, MIT. See THIRD_PARTY_NOTICES.md */

(() => {
  'use strict';

  const HOST_ID = 'sociallite-youtube-home';
  const PLAYER_SELECTOR = '#movie_player';
  const AUTOPLAY_ON_SELECTOR = '.ytp-autonav-toggle-button[aria-checked="true"]';
  const CLICK_COOLDOWN_MS = 500;

  const HOME_LINKS = Object.freeze([
    Object.freeze({ id: 'subscriptions', href: '/feed/subscriptions' }),
    Object.freeze({ id: 'playlists', href: '/feed/playlists' }),
    Object.freeze({ id: 'watchLater', href: '/playlist?list=WL' })
  ]);

  const LABELS = Object.freeze({
    en: Object.freeze({
      title: 'YouTube',
      searchLabel: 'Search YouTube',
      searchPlaceholder: 'Search',
      searchButton: 'Search',
      navLabel: 'Quick links',
      links: Object.freeze({
        subscriptions: 'Subscriptions',
        playlists: 'Playlists',
        watchLater: 'Watch Later'
      })
    }),
    es: Object.freeze({
      title: 'YouTube',
      searchLabel: 'Buscar en YouTube',
      searchPlaceholder: 'Buscar',
      searchButton: 'Buscar',
      navLabel: 'Enlaces rápidos',
      links: Object.freeze({
        subscriptions: 'Suscripciones',
        playlists: 'Listas de reproducción',
        watchLater: 'Ver más tarde'
      })
    })
  });

  function buildSearchUrl(query) {
    const trimmed = typeof query === 'string' ? query.trim() : '';
    if (!trimmed) return null;
    return `/results?search_query=${encodeURIComponent(trimmed)}`;
  }

  function getLanguage(lang) {
    if (typeof lang !== 'string') return 'en';
    const normalized = lang.trim().toLowerCase();
    return normalized === 'es' || normalized.startsWith('es-') || normalized.startsWith('es_')
      ? 'es'
      : 'en';
  }

  function getLabels(lang) {
    return LABELS[getLanguage(lang)];
  }

  function isHomePath(pathname) {
    if (typeof pathname !== 'string') return false;
    return pathname.replace(/\/{2,}/g, '/') === '/';
  }

  function isWatchPath(pathname) {
    if (typeof pathname !== 'string') return false;
    const normalized = pathname.replace(/\/{2,}/g, '/').toLowerCase();
    return normalized === '/watch' || normalized.startsWith('/watch/') ||
      normalized === '/live' || normalized.startsWith('/live/') ||
      /^\/(?:@[^/]+|(?:channel|c|user)\/[^/]+)\/live\/?$/.test(normalized);
  }

  function isPlaylistWatchUrl(url) {
    if (!url || !isWatchPath(url.pathname)) return false;
    const list = url.searchParams ? url.searchParams.get('list') : null;
    return typeof list === 'string' && list.trim().length > 0 && !list.trim().startsWith('RD');
  }

  function shouldDisableAutoplay(url) {
    if (!url || !isWatchPath(url.pathname)) return false;
    return !isPlaylistWatchUrl(url);
  }

  globalThis.SocialLite ??= { policies: {} };
  globalThis.SocialLite.youtubePage = {
    HOME_LINKS,
    LABELS,
    buildSearchUrl,
    getLanguage,
    getLabels,
    isHomePath,
    isWatchPath,
    isPlaylistWatchUrl,
    shouldDisableAutoplay
  };

  if (typeof document === 'undefined' || typeof location === 'undefined') {
    return;
  }

  const HOME_STYLES = `
    :host { all: initial; position: fixed; inset: 0; z-index: 2100;
      display: grid; overflow: auto; padding: 24px; box-sizing: border-box;
      background: #f9f9f9; color: #0f0f0f; font: 16px system-ui; color-scheme: light dark; }
    @media (prefers-color-scheme: dark) { :host { background: #0f0f0f; color: #f1f1f1; } }
    :host-context(html[dark]) { background: #0f0f0f; color: #f1f1f1; }
    .panel { width: min(100%, 560px); margin: auto; display: grid; gap: 24px; }
    h1 { text-align: center; } form, nav { display: flex; flex-wrap: wrap; gap: 12px; }
    input { flex: 1; min-width: 120px; } input, button, a { font: inherit; padding: 12px; }
    a { color: inherit; } .sr-only { position: absolute; width: 1px; height: 1px;
      overflow: hidden; clip: rect(0, 0, 0, 0); }
  `;

  // A <base> element in the page must not redirect these addresses.
  function absoluteUrl(path) {
    return location.origin + path;
  }

  function getPageLanguage() {
    const root = document.documentElement;
    if (!root) return 'en';
    const lang = root.getAttribute('lang') || root.lang || '';
    return getLanguage(lang);
  }

  function removeMinimalHome() {
    const existing = document.getElementById(HOST_ID);
    if (existing) existing.remove();
  }

  function mountMinimalHome() {
    if (document.getElementById(HOST_ID)) return;
    if (!document.body) return;

    const lang = getPageLanguage();
    const labels = getLabels(lang);

    const host = document.createElement('div');
    host.id = HOST_ID;
    const shadow = host.attachShadow({ mode: 'open' });

    const style = document.createElement('style');
    style.textContent = HOME_STYLES;

    const main = document.createElement('main');
    main.className = 'panel';
    main.setAttribute('lang', lang);

    const heading = document.createElement('h1');
    heading.textContent = labels.title;

    const form = document.createElement('form');
    form.setAttribute('role', 'search');
    form.action = absoluteUrl('/results');
    form.method = 'get';

    const label = document.createElement('label');
    label.className = 'sr-only';
    label.setAttribute('for', 'sociallite-yt-search');
    label.textContent = labels.searchLabel;

    const input = document.createElement('input');
    input.id = 'sociallite-yt-search';
    input.name = 'search_query';
    input.type = 'search';
    input.autocomplete = 'off';
    input.placeholder = labels.searchPlaceholder;
    input.setAttribute('aria-label', labels.searchLabel);

    const submit = document.createElement('button');
    submit.type = 'submit';
    submit.textContent = labels.searchButton;

    form.addEventListener('submit', (event) => {
      event.preventDefault();
      const target = buildSearchUrl(input.value);
      if (!target) {
        input.focus();
        return;
      }
      location.assign(absoluteUrl(target));
    });

    form.appendChild(label);
    form.appendChild(input);
    form.appendChild(submit);

    const nav = document.createElement('nav');
    nav.setAttribute('aria-label', labels.navLabel);

    for (const item of HOME_LINKS) {
      const link = document.createElement('a');
      link.href = absoluteUrl(item.href);
      link.textContent = labels.links[item.id];
      nav.appendChild(link);
    }

    main.appendChild(heading);
    main.appendChild(form);
    main.appendChild(nav);

    shadow.appendChild(style);
    shadow.appendChild(main);
    document.body.appendChild(host);

    if (!document.querySelector('ytd-consent-bump-v2-lightbox tp-yt-paper-dialog:not([aria-hidden="true"]):not([hidden]):not([style*="display: none"]):not([style*="display:none"])')) {
      input.focus({ preventScroll: true });
    }
  }

  let playerObserver = null;
  let waitingObserver = null;
  let observedPlayer = null;
  let recheck = null;
  let lastClick = 0;

  function stopObservers() {
    playerObserver?.disconnect();
    waitingObserver?.disconnect();
    playerObserver = waitingObserver = observedPlayer = null;
    clearTimeout(recheck);
    recheck = null;
  }

  function checkToggle() {
    if (!observedPlayer || !shouldDisableAutoplay(new URL(location.href))) return;
    const toggle = observedPlayer.querySelector(AUTOPLAY_ON_SELECTOR);
    if (!toggle) return;
    const delay = CLICK_COOLDOWN_MS - (Date.now() - lastClick);
    if (delay > 0) {
      if (!recheck) recheck = setTimeout(() => { recheck = null; checkToggle(); }, delay);
      return;
    }
    lastClick = Date.now();
    toggle.click();
    if (!recheck) recheck = setTimeout(() => { recheck = null; checkToggle(); }, CLICK_COOLDOWN_MS);
  }

  function findPlayer() {
    if (!shouldDisableAutoplay(new URL(location.href))) return;
    const player = document.querySelector(PLAYER_SELECTOR);
    if (!player) {
      if (!waitingObserver && document.documentElement) {
        waitingObserver = new MutationObserver(findPlayer);
        waitingObserver.observe(document.documentElement, { childList: true, subtree: true });
      }
      return;
    }
    waitingObserver?.disconnect();
    waitingObserver = null;
    if (observedPlayer !== player) {
      playerObserver?.disconnect();
      observedPlayer = player;
      playerObserver = new MutationObserver(checkToggle);
      playerObserver.observe(player, { childList: true, subtree: true, attributes: true, attributeFilter: ['aria-checked'] });
    }
    checkToggle();
  }

  function syncRoute() {
    const url = new URL(location.href);
    if (isHomePath(url.pathname)) mountMinimalHome();
    else removeMinimalHome();
    if (shouldDisableAutoplay(url)) findPlayer();
    else stopObservers();
  }

  document.addEventListener('ended', (event) => {
    const list = new URL(location.href).searchParams.get('list');
    const player = document.querySelector(PLAYER_SELECTOR);
    if (list?.startsWith('RD') && event.target instanceof HTMLMediaElement &&
        player?.contains(event.target) && !player.matches('.ad-showing, .ad-interrupting')) {
      event.target.pause();
      event.stopImmediatePropagation();
    }
  }, true);

  syncRoute();
  document.addEventListener('DOMContentLoaded', syncRoute);
  document.addEventListener('yt-navigate-finish', syncRoute);
  window.addEventListener('popstate', syncRoute);
  window.navigation?.addEventListener('currententrychange', syncRoute);
})();
