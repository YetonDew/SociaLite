import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { checkManifest } from '../../tools/check-manifest.mjs';

const script = fileURLToPath(new URL('../../tools/check-manifest.mjs', import.meta.url));
const valid = {
  manifest_version: 3,
  permissions: ['storage', 'scripting', 'declarativeNetRequestWithHostAccess'],
  optional_permissions: ['storage'],
  host_permissions: ['https://facebook.com/*', 'https://*.instagram.com/*', 'https://youtube.com/*'],
  content_scripts: [{ matches: ['https://www.facebook.com/*'], js: ['x.js'] }],
  externally_connectable: { matches: ['https://instagram.com/*'] },
  web_accessible_resources: [{ resources: ['x.css'], matches: ['https://*.youtube.com/*'] }]
};

test('accepts permitted permissions and hosts', () => assert.deepEqual(checkManifest(valid), []));

test('accepts externally_connectable restricted by ids without matches', () => {
  assert.deepEqual(checkManifest({ ...valid, externally_connectable: { ids: ['abcdefghijklmnopabcdefghijklmnop'] } }), []);
});

test('accepts web accessible resources restricted by extension IDs', () => {
  assert.deepEqual(checkManifest({ ...valid, web_accessible_resources: [{ resources: ['x.css'], extension_ids: ['abcdefghijklmnopabcdefghijklmnop'] }] }), []);
  assert.equal(checkManifest({ ...valid, web_accessible_resources: [null, { matches: 'bad' }] }).length, 2);
});

test('rejects file patterns even when their host looks permitted', () => {
  assert.equal(checkManifest({ ...valid, host_permissions: ['file://facebook.com/*'], content_scripts: [{ matches: ['file://facebook.com/*'] }] }).length, 2);
});

test('rejects broad and lookalike hosts', () => {
  const problems = checkManifest({ ...valid, host_permissions: ['<all_urls>', '*://*/*', 'https://evilfacebook.com/*', 'https://facebook.com.evil.test/*'] });
  assert.equal(problems.length, 4);
});

test('rejects host patterns with non-hostname characters', () => {
  for (const host of ['https://evil.test@facebook.com/*', 'https://facebook.com:x@evil.test/*', 'https://evil.test?.facebook.com/*', 'https://evil.test#.facebook.com/*']) {
    assert.equal(checkManifest({ ...valid, host_permissions: [host] }).length, 1);
  }
});

test('rejects forbidden optional permission and malformed fields', () => {
  const problems = checkManifest({ ...valid, optional_permissions: ['tabs'], permissions: 'storage', content_scripts: [{ matches: 'bad' }] });
  assert.equal(problems.length, 3);
});

test('CLI reports malformed JSON and exit status', () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'manifest-check-'));
  const good = path.join(directory, 'good.json');
  const bad = path.join(directory, 'bad.json');
  fs.writeFileSync(good, JSON.stringify(valid));
  fs.writeFileSync(bad, '{\n  "a": x\n}');
  const accepted = spawnSync(process.execPath, [script, good], { encoding: 'utf8' });
  const rejected = spawnSync(process.execPath, [script, bad], { encoding: 'utf8' });
  assert.equal(accepted.status, 0);
  assert.equal(rejected.status, 1);
  assert.match(rejected.stderr, /unable to read or parse manifest/);
  assert.equal(rejected.stderr.trimEnd().split(/\r?\n/).length, 1);
});

test('CLI runs when invoked from a script path containing spaces', () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'manifest check-'));
  const scriptCopy = path.join(directory, 'check manifest.mjs');
  const bad = path.join(directory, 'bad.json');
  fs.copyFileSync(script, scriptCopy);
  fs.writeFileSync(bad, JSON.stringify({ manifest_version: 2 }));
  const rejected = spawnSync(process.execPath, [scriptCopy, bad], { encoding: 'utf8' });
  assert.equal(rejected.status, 1);
  assert.match(rejected.stderr, /manifest_version must be 3/);
});
