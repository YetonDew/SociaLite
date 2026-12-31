import { test, expect } from '@playwright/test';
import { createHarness } from './harness.mjs';

test('Facebook confines navigation and preserves shared and personal media', async () => {
  const host = 'www.facebook.com';
  const harness = await createHarness({ fixtures: [
    { host, path: '/', file: 'facebook/shared.html' },
    { host, path: '/messages/', file: 'facebook/chat.html' },
    { host, path: /^\/(reel\/1|page\/videos\/slug\/123)$/, file: 'facebook/shared.html' },
    { host, path: /^\/messenger_media\//, file: 'facebook/shared.html' }
  ] });
  try {
    const page = await harness.context.newPage();
    for (const path of ['/marketplace/', '/watch/', '/groups/', '/alice/', '/stories/', '/reels/']) {
      await page.goto(`https://${host}${path}`);
      await expect(page).toHaveURL(`https://${host}/messages/`);
    }
    await page.goto(`https://${host}/`);
    await expect(page).toHaveURL(`https://${host}/messages/`);
    await expect(page.getByText('Marketplace', { exact: true })).toBeHidden();
    await expect(page.getByText('Watch', { exact: true })).toBeHidden();
    await expect(page.getByText('Shared item')).toBeVisible();
    await expect(page.locator('video')).toBeVisible();
    for (const id of ['profile', 'group', 'feed', 'market', 'watch', 'stories', 'reels']) {
      await page.evaluate(() => { window.documentMarker = 'retained'; });
      const requests = harness.requests.length;
      await page.locator(`#${id}`).click();
      await expect(page.locator(`#${id}`)).toBeVisible();
      expect(await page.evaluate(() => window.documentMarker)).toBe('retained');
      expect(harness.requests.slice(requests).filter(url => url.startsWith(host))).toEqual([]);
    }
    await page.locator('#push').click();
    await expect(page).toHaveURL(`https://${host}/messages/`);
    expect(await page.evaluate(() => window.documentMarker)).toBe('retained');
    for (const link of await page.locator('[role=banner] a, [role=navigation] a').all()) {
      if (['/messages/', '/messenger_media?attachment_id=1'].includes(await link.getAttribute('href'))) await expect(link).toBeVisible();
      else await expect(link).toBeHidden();
    }
    await expect(page.getByRole('button', { name: 'Notifications' })).toBeHidden();
    await expect(page.getByRole('button', { name: 'Menu' })).toBeHidden();
    await page.evaluate(() => {
      const button = document.createElement('div'); button.setAttribute('role', 'button'); button.setAttribute('aria-label', 'Notificaciones'); document.querySelector('[role=banner]').append(button);
      const a = document.createElement('a'); a.href = '/groups/'; a.textContent = 'Late group';
      document.querySelector('[role=navigation]').append(a);
    });
    await expect(page.getByText('Late group')).toBeHidden();
    await expect(page.locator('[aria-label=Notificaciones]')).toBeHidden();
    await page.locator('#photo').click();
    await expect(page).toHaveURL(/messenger_media\/photo/);
    await page.goto(`https://${host}/messages/`);
    await page.locator('#file').click();
    await expect(page).toHaveURL(/messenger_media\/file/);
    for (const id of ['reel', 'video']) {
      await page.goto(`https://${host}/messages/`);
      await page.locator(`#${id}`).click();
      await expect(page.locator('html')).toHaveAttribute('data-sociallite-view', 'shared');
      await expect(page.locator('video')).toBeVisible();
      await expect(page.locator('[rel=next]')).toBeHidden();
      await expect(page.locator('[role=complementary]')).toBeHidden();
      if (id === 'reel') {
        const address = page.url();
        await page.evaluate(() => { window.documentMarker = 'retained'; });
        await page.mouse.wheel(0, 500);
        await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
        await page.keyboard.press('ArrowDown');
        await page.keyboard.press('PageDown');
        expect(await page.evaluate(() => [window.advances, window.documentMarker])).toEqual([0, 'retained']);
        await expect(page).toHaveURL(address);
      }
      await page.locator('#advance').click();
      await expect(page).toHaveURL(`https://${host}/messages/`);
    }
  } finally { await harness.close(); }
});
