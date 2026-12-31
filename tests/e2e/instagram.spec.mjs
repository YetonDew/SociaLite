import { test, expect } from '@playwright/test';
import { createHarness } from './harness.mjs';

const origin = 'https://www.instagram.com';
const fixtures = [
  { host: 'www.instagram.com', path: '/', file: 'instagram/feed.html' },
  { host: 'www.instagram.com', path: /^\/direct\//, file: 'instagram/chat.html' },
  { host: 'www.instagram.com', path: /^\/(?:alice\/reel|p|stories)\//, file: 'instagram/shared.html' }
];

test('addresses and chat navigation enforce the Instagram policy', async () => {
  const harness = await createHarness({ fixtures });
  try {
    const page = await harness.context.newPage();
    for (const path of ['/', '/explore/', '/reels/', '/alice/', '/p/one/', '/stories/alice/one/', '/stories/highlights/one/', '/alice/reel/one/']) {
      await page.goto(origin + path);
      await expect(page).toHaveURL(origin + '/direct/inbox/');
      await expect(page.getByText('Signed-in feed content')).toBeHidden();
    }
    await page.goto(origin + '/direct/t/123/');
    await page.evaluate(() => { window.marker = 'original'; });
    for (const id of ['explore', 'profile', 'feed', 'reels']) {
      await page.locator('#' + id).click();
      await page.locator(`[data-path="${{ explore: '/explore/', profile: '/alice/', feed: '/', reels: '/reels/' }[id]}"]`).click();
      await expect(page).toHaveURL(origin + '/direct/t/123/');
      expect(await page.evaluate(() => window.marker)).toBe('original');
    }
    await page.locator('#chat').click();
    await expect(page).toHaveURL(origin + '/direct/t/123/');
    for (const id of ['photo', 'video']) {
      await page.locator('#' + id).click();
      await expect(page.getByRole('dialog')).toBeVisible();
      await expect(page.locator('#media')).toHaveText(id);
      await expect(page.getByRole('dialog').getByRole('button', { name: 'Next' })).toBeVisible();
      await expect(page.getByRole('dialog').getByRole('button', { name: 'Previous' })).toBeVisible();
      await page.locator('#close').click();
    }
    await page.locator('#file').click();
    await expect(page).toHaveURL(origin + '/direct/t/123/?file=1');
    await expect(page.locator('#file')).toBeVisible();
    expect(harness.unexpected).toEqual([]);
  } finally { await harness.close(); }
});

test('shared items open alone and locked viewers do not advance', async () => {
  const harness = await createHarness({ fixtures });
  try {
    const page = await harness.context.newPage();
    for (const [id, path, locked] of [
      ['post', '/p/one/', false], ['reel', '/alice/reel/one/', true],
      ['story', '/stories/alice/one/', true], ['highlight', '/stories/highlights/one/', true]
    ]) {
      await page.goto(origin + '/direct/t/123/');
      await expect(page.locator('#message-' + id)).toBeVisible();
      await expect(page.locator('#' + id)).toBeVisible();
      await page.locator('#' + id).click();
      await expect(page).toHaveURL(origin + path);
      await expect(page.locator('html')).toHaveAttribute('data-sociallite-view', 'shared');
      await expect(page.locator('video')).toBeVisible();
      await expect(page.locator('[rel=next]')).toBeHidden();
      await expect(page.locator('[role=complementary]')).toBeHidden();
      await expect(page.getByText('Author')).toBeHidden();
      await expect(page.getByText('Carousel')).toBeVisible();
      await expect(page.getByText('Previous item')).toBeHidden();
      await page.evaluate(() => {
        const next = document.createElement('a');
        next.rel = 'next'; next.href = '/reel/two/'; next.textContent = 'Late next';
        document.body.append(next);
        const button = document.createElement('button'); button.setAttribute('aria-label', 'Next'); button.textContent = 'Late control'; document.body.append(button);
      });
      await expect(page.getByText('Late next')).toBeHidden();
      await expect(page.getByText('Late control')).toBeHidden();
      if (locked) {
        await page.mouse.wheel(0, 500);
        await page.keyboard.press('Shift');
        await expect(page.locator('body')).toHaveAttribute('data-keyup', 'received');
        await expect(page.locator('#item')).toHaveText('First item');
        await page.keyboard.press('ArrowDown');
        await expect(page.locator('#item')).toHaveText('First item');
        await expect(page).toHaveURL(origin + path);
      }
      await page.getByText('Back to messages').click();
      await expect(page).toHaveURL(origin + '/direct/inbox/');
      await expect(page.locator('#message-' + id)).toBeVisible();
      await expect(page.locator('#' + id)).toBeVisible();
      await page.locator('#' + id).click();
      await page.locator('#another').click();
      await expect(page).toHaveURL(origin + '/direct/inbox/');
    }
  } finally { await harness.close(); }
});
