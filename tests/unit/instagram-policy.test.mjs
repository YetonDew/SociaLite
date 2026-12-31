import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import '../../extension/platforms/instagram/policy.js';

const policy = globalThis.SocialLite.policies.instagram;
const rules = JSON.parse(await readFile(new URL('../../extension/platforms/instagram/rules.json', import.meta.url)));
const cases = ["/", "/direct/inbox/", "/direct-evil", "/accounts/login/", "/p/123", "/reel/123", "/alice/reel/123", "/stories/alice/123", "/explore/", "/alice/"];

cases.push(...['/auth_platform', '/direct-evil', '/loginx', 'https://accountscenter.instagram.com/anything', 'https://l.instagram.com/anything']);

test('network and policy agree for main frame addresses', () => {
  for (const path of cases) {
    const url = new URL(path, 'https://www.instagram.com');
    const result = policy.classify(url);
    const matches = rules.filter(rule => rule.condition.resourceTypes.includes('main_frame') && new RegExp(rule.condition.regexFilter).test(url.href)).sort((a, b) => b.priority - a.priority);
    const redirected = matches[0]?.action.type === 'redirect';
    assert.equal(redirected, !result.allowed && !result.shareable && result.route !== 'entry', path);
  }
  assert.ok(rules.every(rule => JSON.stringify(rule.condition.resourceTypes) === '["main_frame"]'));
  assert.equal(policy.classify(new URL(policy.fallback, 'https://www.instagram.com')).allowed, true);
});

test('review cases have expected classifications', () => {
  for (const path of ['/auth_platform', 'https://accountscenter.instagram.com/anything']) assert.equal(policy.classify(new URL(path, 'https://www.instagram.com')).route, 'auth', path);
  for (const path of ['https://l.instagram.com/anything']) assert.equal(policy.classify(new URL(path, 'https://www.instagram.com')).route, 'external', path);
  for (const path of ['/direct-evil', '/loginx']) assert.equal(policy.classify(new URL(path, 'https://www.instagram.com')).route, 'blocked', path);
});

test('explicit policy results and network decisions', () => {
  const groups = [
    [{allowed:false, route:'entry'}, ['/']],
    [{allowed:false, route:'blocked'}, ['/explore/', '/reels/', '/alice/', '/direct-evil', '/Direct']],
    [{allowed:true, route:'auth'}, ['/accounts/login/', '/challenge', '/two_factor', '/oauth/authorize']],
    [{allowed:true, route:'call'}, ['/call', '/videochat']],
    [{allowed:true, route:'direct'}, ['/direct/inbox/']],
    [{allowed:false, route:'shared', shareable:true, lockScroll:true}, ['/reel/1', '/reels/1', '/alice/reel/1', '/stories/alice/1']],
    [{allowed:false, route:'shared', shareable:true, lockScroll:false}, ['/p/1', '/alice/p/1']]
  ];
  for (const [expected, paths] of groups) for (const path of paths) {
    const url = new URL(path, 'https://www.instagram.com');
    assert.deepEqual(policy.classify(url), expected, path);
    const matches = rules.filter(rule => new RegExp(rule.condition.regexFilter).test(url.href)).sort((a, b) => b.priority - a.priority);
    assert.equal(matches[0]?.action.type === 'redirect', !expected.allowed && !expected.shareable && expected.route !== 'entry', path);
  }
  assert.ok(rules.every(rule => rule.condition.regexFilter.length <= 180));
  for (const rule of rules.filter(rule => rule.action.type === 'redirect')) {
    const url = rule.action.redirect.url;
    const matches = rules.filter(candidate => new RegExp(candidate.condition.regexFilter).test(url)).sort((a, b) => b.priority - a.priority);
    assert.equal(matches[0].action.type, 'allow');
  }
});
