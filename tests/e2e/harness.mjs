import { chromium, expect } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { cp, mkdtemp, readFile, rm } from 'node:fs/promises';
import https from 'node:https';
import { tmpdir } from 'node:os';
import { resolve, join } from 'node:path';

const expectedHost = host => ['instagram.com', 'facebook.com', 'youtube.com'].some(domain => host === domain || host.endsWith(`.${domain}`));
const fixtures = new Map([
  ['www.instagram.com/direct/inbox/', 'fallback.html'],
  ['www.facebook.com/messages/', 'fallback.html'],
  ['www.youtube.com/', 'fallback.html']
]);

// `fixtures` maps an address to a file in tests/fixtures. Entries are { host, path, file }, where path
// is an exact pathname or a RegExp. `redirect` replaces `file` to answer with a 302. The first match wins; anything else gets the shared blocked page.
export async function createHarness({ fixtures: siteFixtures = [] } = {}) {
  const dir = await mkdtemp(join(tmpdir(), 'sociallite-e2e-'));
  let server;
  let context;
  const painted = [];
  const requests = [];
  const unexpected = [];
  try {
    const key = join(dir, 'key.pem');
    const cert = join(dir, 'cert.pem');
    execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-keyout', key, '-out', cert, '-days', '1', '-subj', '/CN=localhost'], { stdio: 'ignore' });
    const pages = Object.fromEntries(await Promise.all(['page.html', 'fallback.html'].map(async name => [name, await readFile(resolve('tests/fixtures/shared', name))])));
    const sitePages = await Promise.all(siteFixtures.map(async entry => ({ ...entry, body: entry.file && await readFile(resolve('tests/fixtures', entry.file)) })));
    server = https.createServer({ key: await readFile(key), cert: await readFile(cert) }, (req, res) => {
      requests.push(`${req.headers.host}${req.url}`);
      const host = (req.headers.host || '').split(':')[0];
      // Browsers contact their own services independently of any page. The resolver
      // sends those requests here, so answer locally without treating them as failures.
      if (host === 'content-autofill.googleapis.com' || host.endsWith('.brave.com')) {
        res.writeHead(404).end();
        return;
      }
      if (!expectedHost(host)) {
        unexpected.push(req.headers.host || 'missing host');
        res.writeHead(404).end();
        return;
      }
      if (req.url === '/__painted') {
        painted.push(req.headers.host);
        res.writeHead(204).end();
        return;
      }
      const path = new URL(req.url, 'https://local').pathname;
      const site = sitePages.find(entry => entry.host === host && (entry.path instanceof RegExp ? entry.path.test(path) : entry.path === path));
      if (site?.redirect) {
        res.writeHead(302, { location: site.redirect, 'cache-control': 'no-store' }).end();
        return;
      }
      const type = site?.file.endsWith('.js') ? 'text/javascript' : 'text/html';
      res.writeHead(200, { 'content-type': `${type}; charset=utf-8`, 'cache-control': 'no-store' });
      res.end(site ? site.body : pages[fixtures.get(`${host}${path}`) || 'page.html']);
    });
    await new Promise((ok, fail) => { server.once('error', fail); server.listen(0, '127.0.0.1', ok); });
    const port = server.address().port;
    const options = {
      headless: true,
      chromiumSandbox: true,
      ignoreDefaultArgs: ['--disable-extensions'],
      args: [
        '--enable-unsafe-extension-debugging', '--ignore-certificate-errors', '--no-proxy-server', '--disable-quic',
        '--disable-background-networking', `--host-resolver-rules=MAP * 127.0.0.1:${port}`
      ]
    };
    if (process.env.SOCIALLITE_BROWSER) options.executablePath = process.env.SOCIALLITE_BROWSER;
    else options.channel = 'chromium';
    context = await chromium.launchPersistentContext(join(dir, 'profile'), options);
    let extensionId;
    await context.route('**/*', async route => {
      const url = new URL(route.request().url());
      if (url.protocol === 'chrome-extension:' && url.hostname === extensionId) return route.continue();
      if (url.protocol !== 'https:' || !expectedHost(url.hostname) || url.port) {
        unexpected.push(url.href);
        await route.abort();
      } else await route.continue();
    });
    const cdp = await context.browser().newBrowserCDPSession();
    // The browser writes files into the folder it loads, so give each run its own copy.
    const extension = join(dir, 'extension');
    await cp(resolve('extension'), extension, { recursive: true, filter: source => !source.endsWith('_metadata') });
    const { id } = await cdp.send('Extensions.loadUnpacked', { path: extension });
    extensionId = id;
    let worker = context.serviceWorkers().find(item => item.url().startsWith(`chrome-extension://${id}/`));
    if (!worker) worker = await context.waitForEvent('serviceworker', { predicate: item => item.url().startsWith(`chrome-extension://${id}/`) });
    await expect.poll(async () => worker.evaluate(async () => {
      const { applied } = await chrome.storage.local.get('applied');
      return Boolean(applied && ['instagram', 'facebook', 'youtube'].every(site => applied.enabled?.[site]));
    })).toBe(true);
    return { context, extensionId, worker, painted, requests, unexpected, async close() {
      await context.close();
      await new Promise(ok => server.close(ok));
      await rm(dir, { recursive: true, force: true });
    } };
  } catch (error) {
    if (context) await context.close();
    if (server?.listening) await new Promise(ok => server.close(ok));
    await rm(dir, { recursive: true, force: true });
    throw error;
  }
}
