import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const POLICY_URL = new URL('../../extension/platforms/youtube/policy.js', import.meta.url);
const PAGE_URL = new URL('../../extension/platforms/youtube/page.js', import.meta.url);
const RULES_URL = new URL('../../extension/platforms/youtube/rules.json', import.meta.url);

// Ensure neither script depends on any chrome API or DOM.
assert.equal(globalThis.chrome, undefined);
assert.equal(globalThis.document, undefined);

await import(POLICY_URL.href);
await import(PAGE_URL.href);

const policy = globalThis.SocialLite.policies.youtube;
const page = globalThis.SocialLite.youtubePage;
const rules = JSON.parse(fs.readFileSync(RULES_URL, 'utf8'));

function matchesAnyRule(href) {
  const matching = rules.filter((rule) => {
    const flags = rule.condition.isUrlFilterCaseSensitive === false ? 'i' : '';
    return new RegExp(rule.condition.regexFilter, flags).test(href);
  });
  matching.sort((a, b) => b.priority - a.priority);
  return matching.length > 0 && matching[0].action.type === 'redirect';
}

test('policy registers fallback "/" and requires no chrome API', () => {
  assert.ok(policy);
  assert.equal(policy.fallback, '/');
  assert.equal(typeof policy.classify, 'function');
  assert.ok(Array.isArray(policy.blockedRoutes));
  assert.ok(policy.blockedRoutes.length > 0);
});

test('classify allows home, watch, search, subscriptions, playlists, history and channel pages', () => {
  const allowed = [
    ['/', 'home'],
    ['/?gl=ES', 'home'],
    ['/watch?v=dQw4w9WgXcQ', 'watch'],
    ['/watch?v=dQw4w9WgXcQ&list=PL12345', 'watch'],
    ['/watch?v=dQw4w9WgXcQ&list=WL', 'watch'],
    ['/live/abc123', 'watch'],
    ['/results?search_query=music', 'search'],
    ['/results?search_query=shorts', 'search'],
    ['/results?search_query=youtube+shorts', 'search'],
    ['/feed/subscriptions', 'subscriptions'],
    ['/feed/playlists', 'playlists'],
    ['/feed/history', 'history'],
    ['/playlist?list=WL', 'playlist'],
    ['/playlist?list=PL12345', 'playlist'],
    ['/@channel', 'channel'],
    ['/@channel/videos', 'channel'],
    ['/@channel/streams', 'channel'],
    ['/@channel/playlists', 'channel'],
    ['/@channel/community', 'channel'],
    ['/@channel/about', 'channel'],
    ['/@channel/shortsfoo', 'channel'],
    ['/channel/UC123456', 'channel'],
    ['/channel/UC123456/videos', 'channel'],
    ['/c/shorts', 'channel'],
    ['/user/shorts', 'channel'],
    ['/c/shorts/videos', 'channel'],
    ['/user/shorts/playlists', 'channel'],
    ['/c/shorts/about', 'channel'],
    ['/c/SomeChannel', 'channel'],
    ['/c/SomeChannel/videos', 'channel'],
    ['/user/SomeUser', 'channel'],
    ['/user/SomeUser/playlists', 'channel'],
    ['/shortsfoo', 'other'],
    ['/feed/trending_now', 'other'],
    ['/feed/you', 'other'],
    ['/gaming-news', 'other'],
    ['/account', 'other']
  ];

  for (const [pathAndQuery, expectedRoute] of allowed) {
    const url = new URL(`https://www.youtube.com${pathAndQuery}`);
    assert.deepEqual(
      policy.classify(url),
      { allowed: true, route: expectedRoute },
      `expected ${pathAndQuery} to be allowed as ${expectedRoute}`
    );
  }
});

test('classify blocks Shorts, trending, explore, gaming and channel Shorts tabs', () => {
  const blocked = [
    ['/shorts', 'shorts'],
    ['/shorts/', 'shorts'],
    ['/shorts/dQw4w9WgXcQ', 'shorts'],
    ['/shorts/dQw4w9WgXcQ?feature=share', 'shorts'],
    ['/shorts/dQw4w9WgXcQ/extra', 'shorts'],
    ['/Shorts/dQw4w9WgXcQ', 'shorts'],
    ['//shorts/dQw4w9WgXcQ', 'shorts'],
    ['/%2fshorts/dQw4w9WgXcQ', 'shorts'],
    ['/shorts%2fdQw4w9WgXcQ', 'shorts'],
    ['/feed/trending', 'trending'],
    ['/feed/trending/', 'trending'],
    ['/feed//trending', 'trending'],
    ['/feed%2ftrending', 'trending'],
    ['/feed/trending?bp=4gINGgt5dG1hX2NoYXJ0cw%3D%3D', 'trending'],
    ['/FEED/TRENDING', 'trending'],
    ['/feed/explore', 'explore'],
    ['/feed/explore/', 'explore'],
    ['/feed//explore', 'explore'],
    ['/feed/explore?gl=ES', 'explore'],
    ['/gaming', 'gaming'],
    ['/gaming/', 'gaming'],
    ['//gaming', 'gaming'],
    ['/gaming/games', 'gaming'],
    ['/@handle/shorts', 'shorts'],
    ['/@handle/shorts/', 'shorts'],
    ['/@handle//shorts', 'shorts'],
    ['/@handle/shorts?si=1', 'shorts'],
    ['/@handle/SHORTS', 'shorts'],
    ['/channel/UC123456/shorts', 'shorts'],
    ['/channel//UC123456//shorts', 'shorts'],
    ['/c/MyChannel/shorts', 'shorts'],
    ['/user/MyUser/shorts', 'shorts'],
    ['/legacyname/shorts', 'shorts'],
    ['/c/shorts/shorts', 'shorts'],
  ];

  for (const [pathAndQuery, expectedRoute] of blocked) {
    const url = new URL(`https://www.youtube.com${pathAndQuery}`);
    assert.deepEqual(
      policy.classify(url),
      { allowed: false, route: expectedRoute },
      `expected ${pathAndQuery} to be blocked as ${expectedRoute}`
    );
  }
});

test('rules.json shares the exact blocked table with policy.js and uses safe RE2 main_frame redirects', () => {
  assert.ok(Array.isArray(rules));
  assert.equal(rules.length, policy.blockedRoutes.length + 2);

  for (const rule of rules) {
    assert.ok(rule.condition.regexFilter.length <= 150);
    assert.equal(rule.condition.isUrlFilterCaseSensitive, false);
  }
  const seenIds = new Set();
  for (let i = 0; i < policy.blockedRoutes.length; i += 1) {
    const rule = rules[i];
    const shared = policy.blockedRoutes[i];
    assert.equal(rule.id, shared.id);
    assert.ok(Number.isInteger(rule.id) && rule.id > 0);
    assert.equal(seenIds.has(rule.id), false);
    seenIds.add(rule.id);

    assert.equal(rule.action.type, 'redirect');
    assert.equal(rule.action.redirect.transform.path, policy.fallback);
    assert.equal(rule.action.redirect.transform.query, '');
    assert.equal(rule.action.redirect.transform.fragment, '');

    assert.deepEqual(rule.condition.resourceTypes, ['main_frame']);
    assert.equal(rule.condition.isUrlFilterCaseSensitive, false);
    assert.ok(rule.condition.regexFilter.length <= 150);
    assert.equal(rule.condition.regexFilter, shared.regexFilter);

    // Reject constructs not supported by RE2 or older JS RegExp engines.
    assert.doesNotMatch(rule.condition.regexFilter, /\(\?[=!<]/);
    assert.doesNotMatch(rule.condition.regexFilter, /\(\?-?[a-z]+:/);
    assert.doesNotMatch(rule.condition.regexFilter, /\\[1-9]/);
  }
});

test('classify and rules.json agree across canonical YouTube origins including local test ports', () => {
  const origins = [
    'https://www.youtube.com',
    'https://m.youtube.com',
    'https://youtube.com',
    'https://www.youtube.com:8443'
  ];
  const paths = [
    '/',
    '/watch?v=abc123',
    '/watch?v=abc123&list=PL123',
    '/results?search_query=shorts',
    '/feed/subscriptions',
    '/feed/playlists',
    '/feed/history',
    '/playlist?list=WL',
    '/c/shorts',
    '/user/shorts',
    '/c/shorts/videos',
    '/user/shorts/playlists',
    '/c/shorts/about',
    '/@creator',
    '/@creator/videos',
    '/@creator/shortsfoo',
    '/shorts',
    '/shorts/',
    '/shorts/abc123',
    '/shorts/abc123?feature=share',
    '/Shorts/abc123',
    '//shorts/abc123',
    '///shorts///abc123',
    '/%2fshorts/abc123',
    '/%2Fshorts/abc123',
    '/shorts%2fabc123',
    '/shorts%20foo',
    '/shortsfoo',
    '/feed/trending',
    '/feed/trending?gl=ES',
    '/FEED/TRENDING',
    '/feed//trending',
    '/feed%2ftrending',
    '/feed/trending%20foo',
    '/feed/trending_now',
    '/feed/explore',
    '/feed//explore',
    '/feed%2Fexplore',
    '/gaming',
    '/gaming/games',
    '//gaming',
    '/gaming-news',
    '/@creator/shorts',
    '/@creator/shorts/',
    '/@creator//shorts',
    '/@creator/shorts%2f',
    '/channel/UC123/shorts',
    '/channel//UC123//shorts',
    '/channel/a%2fb/shorts',
    '/c/Creator/shorts',
    '/user/Creator/shorts',
    '/legacyname/shorts',
    '/c/shorts/shorts'
  ];

  for (const origin of origins) {
    for (const pathAndQuery of paths) {
      const url = new URL(`${origin}${pathAndQuery}`);
      const classifiedBlocked = !policy.classify(url).allowed;
      const ruleBlocked = matchesAnyRule(url.href);
      assert.equal(
        ruleBlocked,
        classifiedBlocked,
        `mismatch for ${url.href}: classify blocked=${classifiedBlocked}, rules blocked=${ruleBlocked}`
      );
    }
  }
});

test('page.js exposes pure home link list and search URL builder with proper encoding', () => {
  assert.deepEqual(
    page.HOME_LINKS.map((link) => link.href),
    ['/feed/subscriptions', '/feed/playlists', '/playlist?list=WL']
  );

  assert.equal(page.buildSearchUrl(''), null);
  assert.equal(page.buildSearchUrl('   \t\n  '), null);
  assert.equal(page.buildSearchUrl(null), null);
  assert.equal(page.buildSearchUrl(undefined), null);
  assert.equal(page.buildSearchUrl(42), null);

  const cases = [
    'cats',
    '  lo-fi & jazz  ',
    'a+b=c?d#e',
    '<script>alert(1)</script>',
    'música clásica española'
  ];
  for (const input of cases) {
    const built = page.buildSearchUrl(input);
    assert.ok(built.startsWith('/results?search_query='));
    const parsed = new URL(built, 'https://www.youtube.com');
    assert.equal(parsed.pathname, '/results');
    assert.equal(parsed.searchParams.get('search_query'), input.trim());
  }

  assert.equal(page.buildSearchUrl('a & b?c#d+e'), '/results?search_query=a%20%26%20b%3Fc%23d%2Be');
});

test('page.js selects Spanish or English labels from page language', () => {
  assert.equal(page.getLanguage('es'), 'es');
  assert.equal(page.getLanguage('es-ES'), 'es');
  assert.equal(page.getLanguage('es-419'), 'es');
  assert.equal(page.getLanguage('ES_MX'), 'es');
  assert.equal(page.getLanguage('en'), 'en');
  assert.equal(page.getLanguage('en-US'), 'en');
  assert.equal(page.getLanguage('fr'), 'en');
  assert.equal(page.getLanguage(''), 'en');
  assert.equal(page.getLanguage(undefined), 'en');

  for (const lang of ['en', 'es']) {
    const labels = page.getLabels(lang);
    assert.ok(labels.searchLabel.length > 0);
    assert.ok(labels.searchButton.length > 0);
    assert.ok(labels.navLabel.length > 0);
    for (const link of page.HOME_LINKS) {
      assert.ok(labels.links[link.id].length > 0);
    }
  }
  assert.notEqual(page.getLabels('es').links.subscriptions, page.getLabels('en').links.subscriptions);
  assert.notEqual(page.getLabels('es').links.playlists, page.getLabels('en').links.playlists);
  assert.notEqual(page.getLabels('es').links.watchLater, page.getLabels('en').links.watchLater);
});

test('page.js disables autoplay on standalone watch pages only, never on playlists', () => {
  assert.equal(page.isHomePath('/'), true);
  assert.equal(page.isHomePath('//'), true);
  assert.equal(page.isHomePath('/watch'), false);

  assert.equal(page.shouldDisableAutoplay(new URL('https://www.youtube.com/watch?v=abc')), true);
  for (const path of ['/live/abc123', '/@channel/live', '/channel/abc/live', '/c/name/live', '/user/name/live']) {
    assert.equal(page.shouldDisableAutoplay(new URL(`https://www.youtube.com${path}`)), true);
    assert.equal(page.shouldDisableAutoplay(new URL(`https://www.youtube.com${path}?list=PL123`)), false);
  }
  assert.equal(page.shouldDisableAutoplay(new URL('https://www.youtube.com/watch?v=abc&list=')), true);
  assert.equal(page.shouldDisableAutoplay(new URL('https://www.youtube.com/watch?v=abc&list=%20%20')), true);

  assert.equal(page.shouldDisableAutoplay(new URL('https://www.youtube.com/watch?v=abc&list=PL123')), false);
  assert.equal(page.shouldDisableAutoplay(new URL('https://www.youtube.com/watch?v=abc&list=WL')), false);
  assert.equal(page.shouldDisableAutoplay(new URL('https://www.youtube.com/playlist?list=WL')), false);
  assert.equal(page.shouldDisableAutoplay(new URL('https://www.youtube.com/')), false);
  assert.equal(page.shouldDisableAutoplay(new URL('https://www.youtube.com/results?search_query=test')), false);
});


test('mixes do not count as playlists', () => {
  assert.equal(page.shouldDisableAutoplay(new URL('https://www.youtube.com/watch?v=a&list=RDa&start_radio=1')), true);
});
