import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import '../../extension/platforms/facebook/policy.js';

const policy = globalThis.SocialLite.policies.facebook;
const rules = JSON.parse(await readFile(new URL('../../extension/platforms/facebook/rules.json', import.meta.url)));
const cases = ["/", "/messages/", "/messagesfoo", "/messenger_media", "/login.php", "/reel/123", "/share/abc", "/watch?v=123", "/watch", "/alice/posts/123", "/stories/123", "/marketplace/", "/alice/"];

cases.push(...['/watch/?v=1', '/watch/live/?v=1', '/photo/?fbid=1', '/share/r/abc/', '/watch', '/watch/', '/share', '/groups/g/posts/1', '/groups/g/permalink/1', '/groups/g', '/two_step_verification', '/auth_platform', '/privacy/consent', '/cookie/consent', '/confirmemail.php', '/logout.php', '/groupcall', '/messagesfoo', '/loginx', '/watchv=1', 'https://accountscenter.facebook.com/anything', 'https://l.facebook.com/anything', 'https://lm.facebook.com/anything']);

test('network and policy agree for main frame addresses', () => {
  for (const path of cases) {
    const url = new URL(path, 'https://www.facebook.com');
    const result = policy.classify(url);
    const matches = rules.filter(rule => rule.condition.resourceTypes.includes('main_frame') && new RegExp(rule.condition.regexFilter).test(url.href)).sort((a, b) => b.priority - a.priority);
    const redirected = matches[0]?.action.type === 'redirect';
    assert.equal(redirected, !result.allowed && !result.shareable && result.route !== 'entry', path);
  }
  assert.ok(rules.every(rule => JSON.stringify(rule.condition.resourceTypes) === '["main_frame"]'));
  assert.equal(policy.classify(new URL(policy.fallback, 'https://www.facebook.com')).allowed, true);
});

test('review cases have expected classifications', () => {
  for (const path of ['/watch/?v=1', '/watch/live/?v=1', '/photo/?fbid=1', '/share/r/abc/', '/groups/g/posts/1', '/groups/g/permalink/1']) assert.equal(policy.classify(new URL(path, 'https://www.facebook.com')).route, 'shared', path);
  for (const path of ['/watch', '/watch/', '/share', '/groups/g', '/messagesfoo', '/loginx', '/watchv=1']) assert.equal(policy.classify(new URL(path, 'https://www.facebook.com')).route, 'blocked', path);
  for (const path of ['/two_step_verification', '/auth_platform', '/privacy/consent', '/cookie/consent', '/confirmemail.php', '/logout.php', 'https://accountscenter.facebook.com/anything']) assert.equal(policy.classify(new URL(path, 'https://www.facebook.com')).route, 'auth', path);
  for (const path of ['/groupcall']) assert.equal(policy.classify(new URL(path, 'https://www.facebook.com')).route, 'call', path);
  for (const path of ['https://l.facebook.com/anything', 'https://lm.facebook.com/anything']) assert.equal(policy.classify(new URL(path, 'https://www.facebook.com')).route, 'external', path);
});

test('explicit policy results and network decisions', () => {
  const groups = [
    [{allowed:false, route:'entry'}, ['/']],
    [{allowed:false, route:'blocked'}, ['/marketplace/', '/groups/', '/alice/', '/messagesfoo', '/Messages', '/watch', '/watch?v=', '/watch?v']],
    [{allowed:true, route:'auth'}, ['/login.php', '/checkpoint', '/recover', '/two_factor', '/privacy/consent', '/dialog/oauth?client_id=1', '/v19.0/dialog/oauth']],
    [{allowed:true, route:'call'}, ['/call', '/videocall/incall/']],
    [{allowed:true, route:'direct'}, ['/messages/', '/messenger_media']],
    [{allowed:false, route:'shared', shareable:true, lockScroll:true}, ['/reel/1', '/stories/1', '/stories/alice/123']],
    [{allowed:false, route:'shared', shareable:true, lockScroll:false}, ['/share/abc', '/watch?v=1', '/alice/videos/1', '/alice/videos/slug/123', '/alice/posts/1', '/permalink.php', '/story.php', '/photo', '/photo.php']]
  ];
  for (const [expected, paths] of groups) for (const path of paths) {
    const url = new URL(path, 'https://www.facebook.com');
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
