(() => {
  'use strict';

  const FALLBACK = '/';
  // Case-sensitive host matching keeps compiled RE2 regexes well within Chromium's 2KB DNR limit.
  // Both WHATWG URL and Chromium's GURL lowercase the scheme and host before matching.
  const HOST_REGEX = '^https?://(?:www\\.|m\\.)?youtube\\.com(?::[0-9]+)?';
  const SLASH_PATTERN = '(?:/|%2[fF])+';
  const PATH_END_PATTERN = '(?:[/?#]|%2[fF]|$)';
  const PATH_SEGMENT_PATTERN = '[^/?#]+';

  function asciiCaseInsensitive(word) {
    return word
      .split('')
      .map((ch) => `[${ch.toLowerCase()}${ch.toUpperCase()}]`)
      .join('');
  }

  function encodeSegment(word) {
    return word
      .split('')
      .map((ch) => {
        const lower = ch.toLowerCase();
        const upper = ch.toUpperCase();
        const lowerHex = lower.charCodeAt(0).toString(16);
        const upperHex = upper.charCodeAt(0).toString(16);
        const hi = `[${upperHex[0]}${lowerHex[0]}]`;
        const loDigit = lowerHex[1];
        const lo = /[a-f]/.test(loDigit) ? `[${loDigit}${loDigit.toUpperCase()}]` : loDigit;
        return `(?:[${lower}${upper}]|%${hi}${lo})`;
      })
      .join('');
  }

  const SHORTS_SEGMENT = encodeSegment('shorts');
  const GAMING_SEGMENT = encodeSegment('gaming');
  const FEED_SEGMENT = asciiCaseInsensitive('feed');
  const TRENDING_SEGMENT = asciiCaseInsensitive('trending');
  const EXPLORE_SEGMENT = asciiCaseInsensitive('explore');
  const CHANNEL_SEGMENT = asciiCaseInsensitive('channel');
  const C_SEGMENT = asciiCaseInsensitive('c');
  const USER_SEGMENT = asciiCaseInsensitive('user');

  // Single source of truth shared with extension/platforms/youtube/rules.json.
  // Both classify() and rules.json evaluate these exact patterns so normalized paths agree.
  // Each regexFilter uses pure RE2 syntax with isUrlFilterCaseSensitive: true to stay well
  // under Chromium declarativeNetRequest's 2KB regex memory limit. Because of that limit,
  // percent-letter decoding is applied to Shorts and Gaming tokens (and %2f / repeated slashes
  // everywhere), while longer multi-segment route names remain plain case-insensitive ASCII.
  const BLOCKED_ROUTES = Object.freeze([
    Object.freeze({
      id: 1,
      route: 'shorts',
      pathPattern: `^${SLASH_PATTERN}${SHORTS_SEGMENT}${PATH_END_PATTERN}`,
      regexFilter: `${HOST_REGEX}${SLASH_PATTERN}${SHORTS_SEGMENT}${PATH_END_PATTERN}`
    }),
    Object.freeze({
      id: 2,
      route: 'trending',
      pathPattern: `^${SLASH_PATTERN}${FEED_SEGMENT}${SLASH_PATTERN}${TRENDING_SEGMENT}${PATH_END_PATTERN}`,
      regexFilter: `${HOST_REGEX}${SLASH_PATTERN}${FEED_SEGMENT}${SLASH_PATTERN}${TRENDING_SEGMENT}${PATH_END_PATTERN}`
    }),
    Object.freeze({
      id: 3,
      route: 'explore',
      pathPattern: `^${SLASH_PATTERN}${FEED_SEGMENT}${SLASH_PATTERN}${EXPLORE_SEGMENT}${PATH_END_PATTERN}`,
      regexFilter: `${HOST_REGEX}${SLASH_PATTERN}${FEED_SEGMENT}${SLASH_PATTERN}${EXPLORE_SEGMENT}${PATH_END_PATTERN}`
    }),
    Object.freeze({
      id: 4,
      route: 'gaming',
      pathPattern: `^${SLASH_PATTERN}${GAMING_SEGMENT}${PATH_END_PATTERN}`,
      regexFilter: `${HOST_REGEX}${SLASH_PATTERN}${GAMING_SEGMENT}${PATH_END_PATTERN}`
    }),
    Object.freeze({
      id: 5,
      route: 'shorts',
      pathPattern: `^${SLASH_PATTERN}${PATH_SEGMENT_PATTERN}${SLASH_PATTERN}${SHORTS_SEGMENT}${PATH_END_PATTERN}`,
      regexFilter: `${HOST_REGEX}${SLASH_PATTERN}${PATH_SEGMENT_PATTERN}${SLASH_PATTERN}${SHORTS_SEGMENT}${PATH_END_PATTERN}`
    }),
    Object.freeze({
      id: 6,
      route: 'shorts',
      pathPattern: `^${SLASH_PATTERN}${CHANNEL_SEGMENT}${SLASH_PATTERN}${PATH_SEGMENT_PATTERN}${SLASH_PATTERN}${SHORTS_SEGMENT}${PATH_END_PATTERN}`,
      regexFilter: `${HOST_REGEX}${SLASH_PATTERN}${CHANNEL_SEGMENT}${SLASH_PATTERN}${PATH_SEGMENT_PATTERN}${SLASH_PATTERN}${SHORTS_SEGMENT}${PATH_END_PATTERN}`
    }),
    Object.freeze({
      id: 7,
      route: 'shorts',
      pathPattern: `^${SLASH_PATTERN}${C_SEGMENT}${SLASH_PATTERN}${PATH_SEGMENT_PATTERN}${SLASH_PATTERN}${SHORTS_SEGMENT}${PATH_END_PATTERN}`,
      regexFilter: `${HOST_REGEX}${SLASH_PATTERN}${C_SEGMENT}${SLASH_PATTERN}${PATH_SEGMENT_PATTERN}${SLASH_PATTERN}${SHORTS_SEGMENT}${PATH_END_PATTERN}`
    }),
    Object.freeze({
      id: 8,
      route: 'shorts',
      pathPattern: `^${SLASH_PATTERN}${USER_SEGMENT}${SLASH_PATTERN}${PATH_SEGMENT_PATTERN}${SLASH_PATTERN}${SHORTS_SEGMENT}${PATH_END_PATTERN}`,
      regexFilter: `${HOST_REGEX}${SLASH_PATTERN}${USER_SEGMENT}${SLASH_PATTERN}${PATH_SEGMENT_PATTERN}${SLASH_PATTERN}${SHORTS_SEGMENT}${PATH_END_PATTERN}`
    })
  ]);

  const COMPILED_BLOCKED_ROUTES = BLOCKED_ROUTES.map((entry) => ({
    route: entry.route,
    regex: new RegExp(entry.pathPattern)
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
