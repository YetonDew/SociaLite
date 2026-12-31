(() => {
  'use strict';

  const FALLBACK = '/';
  const HOST_REGEX = '^https?://(?:www\\.|m\\.)?youtube\\.com(?::[0-9]+)?';
  const SLASH = '(?:/|%2f)+';
  const END = '(?:[/?#]|%2f|$)';
  const routes = [
    ['shorts', `${SLASH}shorts${END}`],
    ['trending', `${SLASH}feed${SLASH}trending${END}`],
    ['explore', `${SLASH}feed${SLASH}explore${END}`],
    ['gaming', `${SLASH}gaming${END}`],
    ['shorts', `${SLASH}(?:[^/?#]+|(?:c|user|channel)${SLASH}[^/?#]+)${SLASH}shorts${END}`]
  ];
  const BLOCKED_ROUTES = Object.freeze(routes.map(([route, pattern], index) => Object.freeze({
    id: index + 1,
    route,
    pathPattern: `^${pattern}`,
    regexFilter: `${HOST_REGEX}${pattern}`
  })));

  const COMPILED_BLOCKED_ROUTES = BLOCKED_ROUTES.map((entry) => ({
    route: entry.route,
    regex: new RegExp(entry.pathPattern, 'i')
  }));

  function ensureLeadingSlash(pathname) {
    const raw = typeof pathname === 'string' && pathname.length > 0 ? pathname : '/';
    return raw.startsWith('/') ? raw : `/${raw}`;
  }

  function routeForAllowedPath(pathname) {
    const collapsed = pathname.replace(/\/{2,}/g, '/');
    const lower = collapsed.toLowerCase();
    if (lower === '/') return 'home';
    if (lower === '/watch' || lower.startsWith('/watch/')) return 'watch';
    if (lower === '/live' || lower.startsWith('/live/')) return 'watch';
    if (lower === '/results' || lower.startsWith('/results/')) return 'search';
    if (lower === '/feed/subscriptions' || lower.startsWith('/feed/subscriptions/')) {
      return 'subscriptions';
    }
    if (lower === '/feed/playlists' || lower.startsWith('/feed/playlists/')) {
      return 'playlists';
    }
    if (lower === '/feed/history' || lower.startsWith('/feed/history/')) {
      return 'history';
    }
    if (lower === '/playlist' || lower.startsWith('/playlist/')) return 'playlist';
    if (/^\/(?:@[^/]+|(?:channel|c|user)\/[^/]+)(?:\/|$)/i.test(collapsed)) {
      return 'channel';
    }
    return 'other';
  }

  function classify(url) {
    const pathname = ensureLeadingSlash(url && typeof url.pathname === 'string' ? url.pathname : '/');
    if (/^(?:\/|%2f)+(?:c|user)(?:\/|%2f)+shorts(?:\/|%2f)+shorts(?:[\/?#]|%2f|$)/i.test(pathname)) {
      return { allowed: false, route: 'shorts' };
    }
    if (/^(?:\/|%2f)+(?:c|user)(?:\/|%2f)+shorts(?:[\/?#]|%2f|$)/i.test(pathname)) {
      return { allowed: true, route: routeForAllowedPath(pathname) };
    }
    for (const entry of COMPILED_BLOCKED_ROUTES) {
      if (entry.regex.test(pathname)) {
        return { allowed: false, route: entry.route };
      }
    }
    return { allowed: true, route: routeForAllowedPath(pathname) };
  }

  globalThis.SocialLite ??= { policies: {} };
  globalThis.SocialLite.policies ??= {};
  globalThis.SocialLite.policies.youtube = {
    fallback: FALLBACK,
    blockedRoutes: BLOCKED_ROUTES,
    classify
  };
})();
