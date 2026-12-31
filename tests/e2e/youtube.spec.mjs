import { test, expect } from '@playwright/test';
import { createHarness } from './harness.mjs';

const fixtures = [{ host: 'www.youtube.com', path: /.*/, file: 'youtube/browser.html' }];

test('home, consent, search and Shorts surfaces', async () => {
  const harness = await createHarness({ fixtures });
  try {
    const page = await harness.context.newPage();
    for (const [query, search, labels] of [['', 'Search YouTube', ['Subscriptions', 'Playlists', 'Watch Later']], ['?lang=es', 'Buscar en YouTube', ['Suscripciones', 'Listas de reproducción', 'Ver más tarde']]]) {
      await page.goto(`https://www.youtube.com/${query}`);
      await page.getByRole('button', { name: 'Accept' }).click();
      await page.evaluate(() => { const empty = document.createElement('ytd-consent-bump-v2-lightbox'); document.body.append(empty); const hidden = document.createElement('div'); hidden.setAttribute('role', 'dialog'); hidden.style.display = 'none'; document.body.append(hidden); const home = document.createElement('ytd-browse'); home.setAttribute('page-subtype', 'home'); home.id = 'late-home'; home.textContent = 'Late home recommendation'; document.body.append(home); });
      await expect(page.locator('#sociallite-youtube-home')).toBeVisible();
      await expect(page.locator('#late-home')).toHaveCSS('display', 'none');
      await expect(page.getByRole('searchbox', { name: search })).toBeVisible();
      for (const label of labels) await expect(page.getByRole('link', { name: label, exact: true })).toBeVisible();
    }
    await page.getByRole('link', { name: 'Suscripciones' }).click();
    await expect(page).toHaveURL(/\/feed\/subscriptions/);
    for (const path of ['/feed/subscriptions', '/@creator/videos', '/results?search_query=cats', '/playlist?list=WL']) {
      await page.goto(`https://www.youtube.com${path}`);
      await expect(page.locator('#regular')).toBeVisible();
      for (const selector of ['#plain-short', '#short-card', '#rich-short', '#short-tab', '#short-chip', '.short-form']) {
        for (const item of await page.locator(selector).all()) await expect(item).toBeHidden();
      }
      await page.evaluate(() => { const el = document.createElement('ytd-reel-shelf-renderer'); el.id = 'late'; el.textContent = 'Late shelf'; document.body.append(el); });
      await expect(page.locator('#late')).toHaveCSS('display', 'none');
    }
    await page.goto('https://www.youtube.com/shorts/example');
    await expect(page).toHaveURL('https://www.youtube.com/');
  } finally { await harness.close(); }
});

test('autoplay, playlists and late recommendations', async () => {
  const harness = await createHarness({ fixtures });
  try {
    const page = await harness.context.newPage();
    for (const [suffix, advances] of [['', false], ['&list=PL123', true], ['&list=RDa', false]]) {
      await page.goto(`https://www.youtube.com/watch?v=one${suffix}`);
      if (!advances) await expect(page.locator('.ytp-autonav-toggle-button')).toHaveAttribute('aria-checked', 'false');
      await page.evaluate(() => { for (const [tag, cls] of [['ytd-watch-next-secondary-results-renderer', ''], ['div', 'html5-endscreen']]) { const el = document.createElement(tag); el.className = cls; el.textContent = 'Late recommendation'; el.id = cls ? 'late-end' : 'late-related'; document.body.append(el); } });
      await expect(page.locator('#late-related')).toHaveCSS('display', 'none');
      await expect(page.locator('#late-end')).toHaveCSS('display', 'none');
      await page.locator('#start').click();
      if (advances) await expect(page).toHaveURL(/v=next/);
      else {
        await expect(page.locator('#movie_player video')).toHaveAttribute('data-ended', suffix ? 'intercepted' : 'handled');
        await expect(page).toHaveURL(new RegExp(`v=one${suffix}`));
      }
    }
  } finally { await harness.close(); }
});


test('mix ad and unrelated media ended events reach their listeners', async () => {
  const harness = await createHarness({ fixtures });
  try {
    const page = await harness.context.newPage();
    await page.goto('https://www.youtube.com/watch?v=one&list=RDa');
    for (const adClass of ['ad-showing', 'ad-interrupting']) {
      const reached = await page.evaluate((name) => {
        const player = document.querySelector('#movie_player');
        player.classList.add(name);
        const video = player.querySelector('video');
        let handled = false;
        video.addEventListener('ended', (event) => { handled = true; event.stopImmediatePropagation(); }, { once: true, capture: true });
        video.dispatchEvent(new Event('ended'));
        player.classList.remove(name);
        return handled;
      }, adClass);
      expect(reached).toBe(true);
    }
    expect(await page.evaluate(() => {
      const audio = document.createElement('audio');
      document.body.append(audio);
      let handled = false;
      audio.addEventListener('ended', () => { handled = true; });
      audio.dispatchEvent(new Event('ended'));
      return handled;
    })).toBe(true);
  } finally { await harness.close(); }
});

test('autoplay toggle added after load is disabled', async () => {
  const harness = await createHarness({ fixtures });
  try {
    const page = await harness.context.newPage();
    await page.goto('https://www.youtube.com/watch?v=one');
    await expect(page.locator('.ytp-autonav-toggle-button')).toHaveAttribute('aria-checked', 'false');
    await page.evaluate(() => {
      document.querySelector('.ytp-autonav-toggle-button').remove();
      const toggle = document.createElement('button');
      toggle.className = 'ytp-autonav-toggle-button';
      toggle.id = 'late-toggle';
      toggle.setAttribute('aria-checked', 'true');
      toggle.addEventListener('click', () => toggle.setAttribute('aria-checked', 'false'));
      document.querySelector('#movie_player').append(toggle);
    });
    await expect(page.locator('#late-toggle')).toHaveAttribute('aria-checked', 'false');
  } finally { await harness.close(); }
});
