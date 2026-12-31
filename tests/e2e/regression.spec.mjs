import { test, expect } from '@playwright/test';
import { createHarness } from './harness.mjs';

const host = 'www.instagram.com';
const origin = `https://${host}`;
const fixtures = [
  { host, path: '/worker.js', file: 'regression/worker.js' },
  { host, path: '/direct/cached/', file: 'shared/page.html' },
  { host, path: /^\/direct\//, file: 'regression/chat.html' },
  { host, path: '/p/one/', file: 'instagram/shared.html' }
];

async function setEnabled(harness, site, enabled) {
  await harness.worker.evaluate(async ({ site, enabled }) => {
    const { settings } = await chrome.storage.local.get('settings');
    const value = settings || { version: 1, enabled: { facebook: true, instagram: true, youtube: true } };
    value.enabled[site] = enabled;
    await chrome.storage.local.set({ settings: value });
  }, { site, enabled });
  await expect.poll(() => harness.worker.evaluate(async site => (await chrome.storage.local.get('applied')).applied?.enabled?.[site], site)).toBe(enabled);
}

test('entry pages are covered until fallback and the paint probe detects an unprotected page', async () => {
  const h = await createHarness();
  try {
    const page = await h.context.newPage();
    for (const [site, domain, fallback] of [['facebook', 'www.facebook.com', '/messages/'], ['instagram', host, '/direct/inbox/']]) {
      await page.goto(`https://${domain}/?blocked`);
      await expect(page).toHaveURL(`https://${domain}${fallback}`);
      expect(h.painted.filter(item => item === domain)).toHaveLength(0);
      await setEnabled(h, site, false);
      await page.goto(`https://${domain}/?blocked`);
      await expect.poll(() => h.painted.includes(domain)).toBe(true);
      await setEnabled(h, site, true);
      await page.reload();
      await expect(page).toHaveURL(`https://${domain}${fallback}`);
    }
  } finally { await h.close(); }
});

test('chat media, conversation navigation, history and modified blocked links', async () => {
  const h = await createHarness({ fixtures });
  try {
    const page = await h.context.newPage();
    await page.goto(origin + '/direct/t/1/');
    for (const selector of ['img', 'video', '#file', '[role=dialog]']) await expect(page.locator(selector)).toBeVisible();
    await page.locator('#conversation').click();
    await expect(page).toHaveURL(origin + '/direct/t/2/');
    await page.evaluate(() => history.pushState({}, '', '/direct/t/3/'));
    await expect(page).toHaveURL(origin + '/direct/t/3/');
    await page.goBack();
    await expect(page).toHaveURL(origin + '/direct/t/2/');
    await page.goForward();
    await expect(page).toHaveURL(origin + '/direct/t/3/');
    const count = h.context.pages().length;
    await page.locator('#blocked').click({ button: 'middle' });
    await page.locator('#blocked').click({ modifiers: [process.platform === 'darwin' ? 'Meta' : 'Control'] });
    expect(h.context.pages()).toHaveLength(count);
    await page.locator('#shared').click();
    await expect(page.locator('html')).toHaveAttribute('data-sociallite-view', 'shared');
    await page.goBack();
    await expect(page).toHaveURL(origin + '/direct/t/3/');
  } finally { await h.close(); }
});

test('a page served by a site service worker is never painted', async () => {
  // The network rules let a shared Reel address through, so the page guard must cover it.
  const cached = origin + '/reel/cached/?blocked';
  const h = await createHarness({ fixtures });
  try {
    const page = await h.context.newPage();
    await page.goto(origin + '/direct/t/1/');
    await page.evaluate(async () => {
      const controlled = new Promise(ok => navigator.serviceWorker.addEventListener('controllerchange', ok, { once: true }));
      await navigator.serviceWorker.register('/worker.js');
      await controlled;
    });
    await page.goto(cached);
    await expect(page).toHaveURL(origin + '/direct/inbox/');
    expect(h.painted).toEqual([]);
    expect(h.requests.filter(item => item.includes('/reel/'))).toEqual([]);

    await setEnabled(h, 'instagram', false);
    await page.goto(cached);
    await expect.poll(() => h.painted.length).toBeGreaterThan(0);
    expect(h.requests.filter(item => item.includes('/reel/'))).toEqual([]);
  } finally { await h.close(); }
});

for (const [name, file] of [['ready', 'sign-in.html'], ['late', 'late-sign-in.html']]) {
  test(`signed out, a ${name} sign-in form at / is shown without a redirect loop`, async () => {
    const sites = [['www.facebook.com', '/messages/'], [host, '/direct/inbox/']];
    const h = await createHarness({ fixtures: sites.flatMap(([site, inbox]) => [
      { host: site, path: inbox, redirect: '/' },
      { host: site, path: '/', file: `regression/${file}` }
    ]) });
    try {
      const page = await h.context.newPage();
      for (const [site, inbox] of sites) {
        for (const start of [inbox, '/']) {
          const before = h.requests.length;
          await page.goto(`https://${site}${start}`).catch(() => {});
          await expect(page.locator('input[type=password]')).toBeVisible({ timeout: 4000 });
          expect(page.url()).toBe(`https://${site}/`);
          expect(h.requests.slice(before).filter(item => item === `${site}/`).length).toBeLessThanOrEqual(2);
        }
      }
    } finally { await h.close(); }
  });
}

test('signed out, a page at / without a form leads to the sign-in page', async () => {
  const h = await createHarness({ fixtures: [
    { host, path: '/direct/inbox/', redirect: '/' },
    { host, path: '/', file: 'regression/no-form.html' },
    { host, path: '/accounts/login/', file: 'regression/sign-in.html' }
  ] });
  try {
    const page = await h.context.newPage();
    await page.goto(origin + '/').catch(() => {});
    await expect(page).toHaveURL(origin + '/accounts/login/', { timeout: 8000 });
    await expect(page.locator('input[type=password]')).toBeVisible();
  } finally { await h.close(); }
});

test('the YouTube home ignores a page base address and other YouTube hosts stay untouched', async () => {
  const h = await createHarness({ fixtures: [{ host: 'www.youtube.com', path: '/', file: 'regression/base.html' }] });
  try {
    const page = await h.context.newPage();
    await page.goto('https://www.youtube.com/');
    const home = page.locator('#sociallite-youtube-home');
    for (const link of await home.locator('a').all()) {
      expect(await link.evaluate(node => node.href)).toMatch(/^https:\/\/www\.youtube\.com\//);
    }
    await home.locator('input').fill('cats');
    await home.locator('input').press('Enter');
    await expect(page).toHaveURL('https://www.youtube.com/results?search_query=cats');
    await page.goto('https://music.youtube.com/');
    await expect(page.locator('#content')).toBeVisible();
    await expect(home).toHaveCount(0);
    expect(h.unexpected).toEqual([]);
  } finally { await h.close(); }
});

test('the site switches work from the popup and survive a browser worker restart', async () => {
  const h = await createHarness();
  try {
    await setEnabled(h, 'instagram', false);
    const cdp = await h.context.browser().newBrowserCDPSession();
    const workers = async () => (await cdp.send('Target.getTargets')).targetInfos.filter(item => item.type === 'service_worker' && item.url.includes(h.extensionId));
    const [target] = await workers();
    await cdp.send('Target.closeTarget', { targetId: target.targetId });
    await expect.poll(async () => (await workers()).length).toBe(0);

    const page = await h.context.newPage();
    await page.goto(origin + '/explore/?blocked');
    await expect(page).toHaveURL(origin + '/explore/?blocked');
    await expect(page.locator('#content')).toBeVisible();
    await page.goto('https://www.facebook.com/marketplace/?blocked');
    await expect(page).toHaveURL('https://www.facebook.com/messages/');

    // Changing a switch wakes the worker.
    const popup = await h.context.newPage();
    await popup.goto(`chrome-extension://${h.extensionId}/popup/popup.html`);
    await expect(popup.locator('#instagram')).not.toBeChecked();
    await popup.locator('#instagram').check();
    await expect(popup.locator('#instagram-status')).toHaveText('Instagram: Applied');
    await page.goto(origin + '/explore/?blocked');
    await expect(page).toHaveURL(origin + '/direct/inbox/');
  } finally { await h.close(); }
});

test('adding 5000 chat messages stays fast', async () => {
  const h = await createHarness({ fixtures });
  try {
    const page = await h.context.newPage();
    const measure = async () => {
      await page.goto(origin + '/direct/t/1/');
      return page.evaluate(async () => {
        const times = [];
        for (let run = 0; run < 9; run += 1) {
          const list = document.createElement('div');
          document.body.append(list);
          const start = performance.now();
          for (let index = 0; index < 5000; index += 1) {
            const row = document.createElement('div');
            row.innerHTML = `<span>Message ${index}</span><a href="/direct/t/${index}/">Open</a>`;
            list.append(row);
            if (index % 100 === 0) await Promise.resolve();
          }
          list.getBoundingClientRect();
          await new Promise(ok => setTimeout(ok));
          times.push(performance.now() - start);
          list.remove();
        }
        return times.sort((a, b) => a - b)[4];
      });
    };
    await measure();
    const on = await measure();
    await setEnabled(h, 'instagram', false);
    const off = await measure();
    console.log(`5000 messages: ${on.toFixed(1)} ms on, ${off.toFixed(1)} ms off`);
    expect(on).toBeLessThanOrEqual(off * 1.5);
  } finally { await h.close(); }
});
